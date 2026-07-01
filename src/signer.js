/**
 * AWS SigV4 签名工具
 * 用于对 Cloudflare R2 S3 API 请求进行签名认证
 */

/**
 * 将 ArrayBuffer 转换为十六进制字符串
 */
function toHex(buffer) {
  return Array.from(new Uint8Array(buffer))
    .map(b => b.toString(16).padStart(2, '0'))
    .join('');
}

/**
 * 计算 SHA256 哈希
 */
async function sha256(message) {
  const data = typeof message === 'string' ? new TextEncoder().encode(message) : message;
  const hash = await crypto.subtle.digest('SHA-256', data);
  return toHex(hash);
}

/**
 * 计算 HMAC-SHA256
 */
async function hmacSha256(key, message) {
  const keyData = typeof key === 'string' ? new TextEncoder().encode(key) : key;
  const msgData = typeof message === 'string' ? new TextEncoder().encode(message) : message;
  const cryptoKey = await crypto.subtle.importKey(
    'raw', keyData, { name: 'HMAC', hash: 'SHA-256' },
    false, ['sign']
  );
  const signature = await crypto.subtle.sign('HMAC', cryptoKey, msgData);
  return new Uint8Array(signature);
}

/**
 * 获取签名密钥链
 */
async function getSignatureKey(secretKey, dateStamp, region, service) {
  const kDate = await hmacSha256(`AWS4${secretKey}`, dateStamp);
  const kRegion = await hmacSha256(kDate, region);
  const kService = await hmacSha256(kRegion, service);
  const kSigning = await hmacSha256(kService, 'aws4_request');
  return kSigning;
}

/**
 * URI 编码 (S3 需要的百分比编码)
 */
function uriEncode(input) {
  return encodeURIComponent(input)
    .replace(/[!'()*]/g, c => '%' + c.charCodeAt(0).toString(16).toUpperCase())
    .replace(/%7E/g, '~');
}

/**
 * 构建规范请求并返回签名
 */
export async function signRequest({
  method = 'GET',
  path = '/',
  queryString = '',
  headers = {},
  body = '',
  accessKeyId,
  secretAccessKey,
  region = 'auto',
  service = 's3',
}) {
  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]/g, '').replace(/\.\d{3}/, '');
  const dateStamp = amzDate.slice(0, 8);

  // 规范化请求 - path 已由调用方编码 (signedFetch)
  const canonicalUri = path;
  
  // 规范查询字符串: 按字母序排序参数 (AWS SigV4 要求)
  let canonicalQueryString = queryString;
  if (queryString) {
    canonicalQueryString = queryString
      .split('&')
      .filter(Boolean)
      .sort((a, b) => {
        const keyA = a.split('=')[0];
        const keyB = b.split('=')[0];
        return keyA < keyB ? -1 : keyA > keyB ? 1 : 0;
      })
      .join('&');
  }
  
  // 加入日期头
  const allHeaders = {
    'host': headers['host'] || '',
    'x-amz-content-sha256': body ? await sha256(body) : await sha256(''),
    'x-amz-date': amzDate,
    ...headers,
  };
  delete allHeaders['host']; // 重新设置确保非空
  allHeaders['host'] = headers['host'] || '';

  // 排序头
  const sortedKeys = Object.keys(allHeaders).sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase()));
  const canonicalHeaders = sortedKeys.map(k => `${k.toLowerCase()}:${allHeaders[k]}\n`).join('');
  const signedHeaders = sortedKeys.map(k => k.toLowerCase()).join(';');

  const payloadHash = body ? await sha256(body) : await sha256('');
  
  const canonicalRequest = [
    method,
    canonicalUri,
    canonicalQueryString,
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join('\n');

  // 构建待签字符串
  const credentialScope = `${dateStamp}/${region}/${service}/aws4_request`;
  const hashedCanonicalRequest = await sha256(canonicalRequest);
  
  const stringToSign = [
    'AWS4-HMAC-SHA256',
    amzDate,
    credentialScope,
    hashedCanonicalRequest,
  ].join('\n');

  // 计算签名
  const signingKey = await getSignatureKey(secretAccessKey, dateStamp, region, service);
  const signatureBytes = await hmacSha256(signingKey, stringToSign);
  const signature = toHex(signatureBytes);

  // 构建 Authorization 头
  const authorizationHeader = 'AWS4-HMAC-SHA256 ' + [
    `Credential=${accessKeyId}/${credentialScope}`,
    `SignedHeaders=${signedHeaders}`,
    `Signature=${signature}`,
  ].join(', ');

  return {
    authorizationHeader,
    amzDate,
    signedHeaders,
  };
}

/**
 * 对 R2 请求进行签名并发起 fetch
 */
export async function signedFetch({
  method = 'GET',
  endpoint,       // e.g. https://<account>.r2.cloudflarestorage.com
  bucket = '',
  key = '',
  queryString = '',
  body = null,
  extraHeaders = {},
  accessKeyId,
  secretAccessKey,
}) {
  // 对每个路径段单独编码，保留 / 作为 S3 key 的路径分隔符
  const encodedBucket = bucket ? uriEncode(bucket) : '';
  const encodedKey = key ? key.split('/').map(uriEncode).join('/') : '';
  const path = encodedBucket ? (encodedKey ? `/${encodedBucket}/${encodedKey}` : `/${encodedBucket}`) : '/';
  const url = `${endpoint}${path}${queryString ? '?' + queryString : ''}`;
  const host = new URL(url).hostname;

  const { authorizationHeader, amzDate } = await signRequest({
    method,
    path,
    queryString,
    headers: { host, ...extraHeaders },
    body: body || '',
    accessKeyId,
    secretAccessKey,
    region: 'auto',
    service: 's3',
  });

  const response = await fetch(url, {
    method,
    headers: {
      'host': host,
      'x-amz-date': amzDate,
      'x-amz-content-sha256': body ? await sha256(body) : await sha256(''),
      'authorization': authorizationHeader,
      ...extraHeaders,
    },
    body: body,
  });

  return response;
}
