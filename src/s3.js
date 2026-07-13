/**
 * S3 API 操作封装
 * 提供针对 Cloudflare R2 的高级 S3 API 操作
 */
import { signedFetch } from './signer.js';

/**
 * 解析 XML 响应 (R2 S3 API 返回 XML)
 */
function parseXml(xmlText) {
  // 简易 XML 解析器，仅解析 R2 S3 API 返回的已知结构
  const result = {};
  
  // 提取 Namespace 内的标签
  const cleanXml = xmlText.replace(/<[?][^>]*[?]>/g, '').trim();
  
  function parseTag(xml, tagName) {
    const regex = new RegExp(`<${tagName}(?:[^>]*)>([\\s\\S]*?)<\\/${tagName}>`, 'g');
    const matches = [];
    let match;
    while ((match = regex.exec(xml)) !== null) {
      const inner = match[1].trim();
      // 检查是否有子标签
      if (/<[a-zA-Z]/.test(inner)) {
        const children = {};
        const childRegex = /<([a-zA-Z]+)(?:[^>]*)>([\s\S]*?)<\/\1>/g;
        let childMatch;
        while ((childMatch = childRegex.exec(inner)) !== null) {
          children[childMatch[1]] = childMatch[2].trim();
        }
        if (Object.keys(children).length > 0) {
          matches.push(children);
        } else {
          matches.push(inner);
        }
      } else {
        matches.push(inner);
      }
    }
    return matches.length === 1 ? matches[0] : matches.length > 0 ? matches : null;
  }

  // 提取所有顶层标签
  const topTags = cleanXml.match(/<([a-zA-Z]+)(?:[^>]*)>/g) || [];
  const parsed = {};
  
  // 手动处理已知的 R2 响应结构
  if (cleanXml.includes('<ListAllMyBucketsResult')) {
    // 提取所有 Buckets
    const bucketsRaw = cleanXml.match(/<Bucket>[\s\S]*?<\/Bucket>/g) || [];
    parsed.Buckets = bucketsRaw.map(bXml => ({
      Name: bXml.match(/<Name>([^<]*)<\/Name>/)?.[1] || '',
      CreationDate: bXml.match(/<CreationDate>([^<]*)<\/CreationDate>/)?.[1] || '',
    }));
    parsed.Owner = {
      ID: cleanXml.match(/<ID>([^<]*)<\/ID>/)?.[1] || '',
      DisplayName: cleanXml.match(/<DisplayName>([^<]*)<\/DisplayName>/)?.[1] || '',
    };
    return parsed;
  }
  
  if (cleanXml.includes('<ListBucketResult')) {
    const items = [];
    const contents = cleanXml.match(/<Contents>[\s\S]*?<\/Contents>/g) || [];
    contents.forEach(cXml => {
      items.push({
        Key: cXml.match(/<Key>([^<]*)<\/Key>/)?.[1] || '',
        Size: parseInt(cXml.match(/<Size>(\d+)<\/Size>/)?.[1] || '0'),
        LastModified: cXml.match(/<LastModified>([^<]*)<\/LastModified>/)?.[1] || '',
        ETag: cXml.match(/<ETag>([^<]*)<\/ETag>/)?.[1] || '',
      });
    });
    
    const prefixes = [];
    const commonPrefixes = cleanXml.match(/<CommonPrefixes>[\s\S]*?<\/CommonPrefixes>/g) || [];
    commonPrefixes.forEach(pXml => {
      const prefix = pXml.match(/<Prefix>([^<]*)<\/Prefix>/)?.[1];
      if (prefix) prefixes.push(prefix);
    });
    
    return {
      Name: cleanXml.match(/<Name>([^<]*)<\/Name>/)?.[1] || '',
      Prefix: cleanXml.match(/<Prefix>([^<]*)<\/Prefix>/)?.[1] || '',
      Delimiter: cleanXml.match(/<Delimiter>([^<]*)<\/Delimiter>/)?.[1] || '',
      IsTruncated: cleanXml.match(/<IsTruncated>([^<]*)<\/IsTruncated>/)?.[1] === 'true',
      MaxKeys: parseInt(cleanXml.match(/<MaxKeys>(\d+)<\/MaxKeys>/)?.[1] || '1000'),
      Contents: items,
      CommonPrefixes: prefixes.map(p => ({ Prefix: p })),
    };
  }

  // 通用回退：提取所有字段
  const fieldRegex = /<([a-zA-Z]+)>([^<]*)<\/([a-zA-Z]+)>/g;
  let fMatch;
  while ((fMatch = fieldRegex.exec(cleanXml)) !== null) {
    parsed[fMatch[1]] = fMatch[2];
  }
  
  return parsed;
}

/**
 * 从 R2 S3 响应中提取错误信息
 */
async function extractError(response, bodyText) {
  try {
    const parsed = parseXml(bodyText);
    return parsed.Message || parsed.Code || `HTTP ${response.status}`;
  } catch {
    return bodyText.slice(0, 200) || `HTTP ${response.status}`;
  }
}

/**
 * 获取 S3 客户端实例
 */
export function createS3Client(env) {
  const accountId = env.R2_ACCOUNT_ID;
  const accessKeyId = env.R2_ACCESS_KEY_ID;
  const secretAccessKey = env.R2_SECRET_ACCESS_KEY;
  const endpoint = env.R2_ENDPOINT || `https://${accountId}.r2.cloudflarestorage.com`;

  if (!accountId || !accessKeyId || !secretAccessKey) {
    throw new Error('缺少 R2 配置。请设置 R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY');
  }

  return {
    /**
     * 列出所有存储桶
     */
    async listBuckets() {
      const response = await signedFetch({
        method: 'GET',
        endpoint,
        accessKeyId,
        secretAccessKey,
      });
      const text = await response.text();
      if (!response.ok) {
        throw new Error(await extractError(response, text));
      }
      const parsed = parseXml(text);
      return (parsed.Buckets || []).map(b => ({
        name: b.Name,
        creationDate: b.CreationDate,
      }));
    },

    /**
     * 创建存储桶
     */
    async createBucket(name) {
      const response = await signedFetch({
        method: 'PUT',
        endpoint,
        bucket: name,
        accessKeyId,
        secretAccessKey,
      });
      if (!response.ok) {
        const text = await response.text();
        throw new Error(await extractError(response, text));
      }
      return { success: true };
    },

    /**
     * 列出存储桶中的对象（支持前缀和分隔符）
     */
    async listObjects(bucket, { prefix = '', delimiter = '/', maxKeys = 1000 } = {}) {
      const params = new URLSearchParams();
      if (prefix) params.set('prefix', prefix);
      if (delimiter) params.set('delimiter', delimiter);
      if (maxKeys !== 1000) params.set('max-keys', String(maxKeys));

      const response = await signedFetch({
        method: 'GET',
        endpoint,
        bucket,
        queryString: params.toString(),
        accessKeyId,
        secretAccessKey,
      });
      const text = await response.text();
      if (!response.ok) {
        throw new Error(await extractError(response, text));
      }
      const parsed = parseXml(text);
      
      // 解析文件和文件夹
      const files = (parsed.Contents || [])
        .filter(item => item.Key && !item.Key.endsWith('/'))
        .map(item => ({
          key: item.Key,
          name: item.Key.replace(prefix, ''),
          size: item.Size,
          lastModified: item.LastModified,
          etag: item.ETag,
        }));

      const folders = (parsed.CommonPrefixes || [])
        .map(p => ({
          prefix: p.Prefix,
          name: p.Prefix.replace(prefix, '').replace(/\/$/, ''),
        }));

      return { files, folders, isTruncated: parsed.IsTruncated };
    },

    /**
     * 上传文件
     */
    async uploadFile(bucket, key, body, contentType = 'application/octet-stream') {
      const response = await signedFetch({
        method: 'PUT',
        endpoint,
        bucket,
        key,
        body,
        extraHeaders: {
          'Content-Type': contentType,
        },
        accessKeyId,
        secretAccessKey,
      });
      if (!response.ok) {
        const text = await response.text();
        throw new Error(await extractError(response, text));
      }
      return { success: true, etag: response.headers.get('ETag') };
    },

    /**
     * 下载文件
     */
    async downloadFile(bucket, key) {
      return signedFetch({
        method: 'GET',
        endpoint,
        bucket,
        key,
        accessKeyId,
        secretAccessKey,
      });
    },

    /**
     * 删除文件
     */
    async deleteFile(bucket, key) {
      const response = await signedFetch({
        method: 'DELETE',
        endpoint,
        bucket,
        key,
        accessKeyId,
        secretAccessKey,
      });
      if (!response.ok) {
        const text = await response.text();
        throw new Error(await extractError(response, text));
      }
      return { success: true };
    },

    /**
     * 创建文件夹（通过创建带有结尾 / 的空对象）
     */
    async createFolder(bucket, prefix) {
      const folderKey = prefix.endsWith('/') ? prefix : prefix + '/';
      return this.uploadFile(bucket, folderKey, '', 'application/x-directory');
    },

    /**
     * 获取文件信息
     */
    async headObject(bucket, key) {
      const response = await signedFetch({
        method: 'HEAD',
        endpoint,
        bucket,
        key,
        accessKeyId,
        secretAccessKey,
      });
      if (!response.ok) {
        return null;
      }
      return {
        key,
        size: parseInt(response.headers.get('Content-Length') || '0'),
        contentType: response.headers.get('Content-Type'),
        lastModified: response.headers.get('Last-Modified'),
        etag: response.headers.get('ETag'),
      };
    },

    /**
     * 生成预签名下载 URL (30 分钟有效)
     * 注意：这里用简单方式返回直接通过 Worker 的下载 URL
     */
    getDownloadUrl(bucket, key) {
      return `/api/download?bucket=${encodeURIComponent(bucket)}&key=${encodeURIComponent(key)}`;
    },
  };
}
