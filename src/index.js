/**
 * R2 Manager — Cloudflare Worker
 * 管理 Cloudflare R2 存储桶和文件
 */
import { createS3Client } from './s3.js';

// ============================================================
// 配置
// ============================================================
const ALLOWED_ORIGINS = '*';
const MAX_UPLOAD_SIZE = 100 * 1024 * 1024; // 100MB

// ============================================================
// 工具函数
// ============================================================
function corsHeaders(origin) {
  return {
    'Access-Control-Allow-Origin': origin || '*',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Max-Age': '86400',
  };
}

function jsonResponse(data, status = 200, origin) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json',
      ...corsHeaders(origin),
    },
  });
}

function errorResponse(message, status = 400, origin) {
  return jsonResponse({ error: message }, status, origin);
}

// ============================================================
// 前端 HTML
// ============================================================
const HTML_TEMPLATE = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>R2 Manager — Cloudflare R2 文件管理</title>
<link rel="icon" href="data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'><text y='.9em' font-size='90'>☁️</text></svg>">
<meta name="description" content="Cloudflare R2 存储桶文件管理工具">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&display=swap" rel="stylesheet">
<style>
  :root {
    --primary: #3b82f6;
    --primary-hover: #2563eb;
    --primary-light: #eff6ff;
    --primary-ring: rgba(59,130,246,0.25);
    --bg: #f8fafc;
    --surface: #ffffff;
    --text: #0f172a;
    --text-secondary: #64748b;
    --text-muted: #94a3b8;
    --border: #e2e8f0;
    --border-light: #f1f5f9;
    --danger: #ef4444;
    --danger-hover: #dc2626;
    --danger-light: #fef2f2;
    --success: #10b981;
    --success-light: #ecfdf5;
    --shadow-sm: 0 1px 2px rgba(59,130,246,0.06);
    --shadow: 0 1px 3px rgba(59,130,246,0.08), 0 1px 2px rgba(59,130,246,0.04);
    --shadow-lg: 0 10px 25px rgba(59,130,246,0.10), 0 4px 10px rgba(59,130,246,0.04);
    --radius: 8px;
    --radius-sm: 6px;
    --radius-xs: 4px;
    --sidebar-w: 240px;
    --header-h: 56px;
    --transition: 0.15s ease;
    --z-header: 100;
    --z-modal: 200;
    --z-toast: 300;
  }
  *,*::before,*::after{box-sizing:border-box;margin:0;padding:0}
  html{scroll-behavior:smooth}
  body{
    font-family:'Inter',-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Oxygen,Ubuntu,sans-serif;
    background:var(--bg);color:var(--text);line-height:1.5;
    -webkit-font-smoothing:antialiased;-moz-osx-font-smoothing:grayscale;
  }
  /* 微纹理背景 */
  body::before{
    content:'';position:fixed;inset:0;pointer-events:none;z-index:-1;
    opacity:.35;
    background-image:url("data:image/svg+xml,%3Csvg width='60' height='60' viewBox='0 0 60 60' xmlns='http://www.w3.org/2000/svg'%3E%3Cg fill='none' fill-rule='evenodd'%3E%3Cg fill='%239ca3af' fill-opacity='0.15'%3E%3Cpath d='M36 34v-4h-2v4h-4v2h4v4h2v-4h4v-2h-4zm0-30V0h-2v4h-4v2h4v4h2V6h4V4h-4zM6 34v-4H4v4H0v2h4v4h2v-4h4v-2H6zM6 4V0H4v4H0v2h4v4h2V6h4V4H6z'/%3E%3C/g%3E%3C/g%3E%3C/svg%3E");
  }

  /* ── Header ── */
  .header{
    position:fixed;top:0;left:0;right:0;height:var(--header-h);
    background:rgba(255,255,255,0.85);backdrop-filter:blur(14px) saturate(1.2);
    border-bottom:1px solid var(--border);
    display:flex;align-items:center;padding:0 20px;z-index:var(--z-header);
  }
  .header::after{
    content:'';position:absolute;inset:0;pointer-events:none;
    box-shadow:inset 0 1px 0 rgba(255,255,255,0.5);
  }
  .header-logo{display:flex;align-items:center;gap:8px;font-size:17px;font-weight:600;color:var(--text);letter-spacing:-0.02em}
  .header-logo span{font-size:22px}
  .header-status{margin-left:auto;display:flex;align-items:center;gap:6px;font-size:13px;color:var(--text-muted)}
  .header-status .dot{width:7px;height:7px;border-radius:50%;background:var(--success)}
  .header-status .dot.loading{background:#f59e0b;animation:pulse 1.2s infinite}
  .header-status .dot.error{background:var(--danger)}
  @keyframes pulse{0%,100%{opacity:1}50%{opacity:0.3}}
  .header-refresh{
    width:32px;height:32px;border:none;border-radius:var(--radius-sm);
    background:transparent;cursor:pointer;display:flex;align-items:center;justify-content:center;
    font-size:16px;color:var(--text-muted);transition:all var(--transition);margin-left:4px;
  }
  .header-refresh:hover{background:var(--bg);color:var(--text)}
  .header-refresh:active{transform:scale(.92)}
  .header-refresh:focus-visible{outline:2px solid var(--primary);outline-offset:2px}
  .header-refresh.spinning svg{animation:spin .6s linear}
  @keyframes spin{to{transform:rotate(360deg)}}

  /* ── Layout ── */
  .layout{display:flex;margin-top:var(--header-h);min-height:calc(100vh - var(--header-h))}

  /* ── Sidebar ── */
  .sidebar{
    width:var(--sidebar-w);min-width:var(--sidebar-w);
    background:var(--surface);border-right:1px solid var(--border);
    display:flex;flex-direction:column;height:calc(100vh - var(--header-h));
    position:sticky;top:var(--header-h);overflow:hidden;
  }
  .sidebar-head{
    padding:16px 16px 8px;font-size:11px;font-weight:600;
    text-transform:uppercase;letter-spacing:.06em;color:var(--text-muted);
    display:flex;align-items:center;justify-content:space-between;
  }
  .sidebar-add{
    border:none;background:none;color:var(--text-muted);cursor:pointer;
    padding:2px 4px;border-radius:var(--radius-sm);line-height:1;
    transition:all var(--transition);
  }
  .sidebar-add:hover{color:var(--primary);background:var(--primary-light)}
  .bucket-list{flex:1;overflow-y:auto;padding:4px 8px}
  .bucket-item{
    display:flex;align-items:center;gap:10px;width:100%;
    padding:9px 10px;border-radius:var(--radius-sm);
    border:none;background:none;cursor:pointer;text-align:left;
    font-size:13px;color:var(--text-secondary);transition:all var(--transition);
  }
  .bucket-item:hover{background:var(--primary-light);color:var(--primary)}
  .bucket-item.active{background:var(--primary);color:#fff}
  .bucket-item:focus-visible{outline:2px solid var(--primary);outline-offset:-2px}
  .bucket-item .icon{font-size:16px;flex-shrink:0}
  .bucket-item .name{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .sidebar-footer{
    padding:12px 16px;border-top:1px solid var(--border);
    font-size:12px;color:var(--text-muted);text-align:center;
  }

  /* ── Main ── */
  .main{flex:1;min-width:0;padding:24px 32px;display:flex;flex-direction:column}
  #content{flex:1;display:flex;flex-direction:column;min-height:0;overflow-y:auto}

  /* ── Breadcrumb ── */
  .breadcrumb{
    display:flex;align-items:center;gap:4px;
    font-size:14px;margin-bottom:20px;flex-wrap:wrap;
  }
  .breadcrumb a{
    color:var(--text-secondary);text-decoration:none;cursor:pointer;
    padding:3px 8px;border-radius:var(--radius-sm);transition:all var(--transition);
    display:inline-flex;align-items:center;gap:4px;
  }
  .breadcrumb a:hover{background:var(--primary-light);color:var(--primary)}
  .breadcrumb a.current{color:var(--text);font-weight:500}
  .breadcrumb .sep{color:var(--text-muted);font-size:11px;user-select:none}

  /* ── Toolbar ── */
  .toolbar{display:flex;align-items:center;gap:8px;margin-bottom:20px;flex-wrap:wrap}
  .toolbar .spacer{flex:1}
  .btn{
    display:inline-flex;align-items:center;gap:6px;
    padding:8px 16px;border:none;border-radius:var(--radius-sm);
    font-size:13px;font-weight:500;cursor:pointer;white-space:nowrap;
    transition:all var(--transition);text-decoration:none;
    background:var(--surface);color:var(--text);border:1px solid var(--border);
  }
  .btn:hover{border-color:var(--text-muted);background:#fafafa}
  .btn:active{transform:scale(.97)}
  .btn:focus-visible{outline:2px solid var(--primary);outline-offset:2px}
  .btn-primary{background:var(--primary);color:#fff;border-color:var(--primary)}
  .btn-primary:hover{background:var(--primary-hover);border-color:var(--primary-hover)}
  .btn-primary:active{transform:scale(.97)}
  .btn-ghost{border:none;background:transparent;color:var(--text-secondary);padding:8px 10px}
  .btn-ghost:hover{background:var(--bg);border-color:transparent}
  .btn-ghost:active{transform:scale(.97)}
  .btn-sm{padding:6px 12px;font-size:12px}
  .btn:disabled{opacity:.5;cursor:not-allowed}
  .btn .icon{font-size:15px;line-height:1}

  /* ── View toggle ── */
  .view-toggle{
    display:flex;gap:2px;background:var(--bg);border-radius:var(--radius-sm);
    padding:2px;border:1px solid var(--border);
  }
  .view-toggle button{
    width:30px;height:26px;border:none;border-radius:4px;
    cursor:pointer;background:transparent;font-size:13px;
    color:var(--text-muted);transition:all var(--transition);
    display:flex;align-items:center;justify-content:center;
  }
  .view-toggle button.active{background:var(--surface);color:var(--primary);box-shadow:var(--shadow-sm)}
  .view-toggle button:hover{color:var(--text)}
  .view-toggle button:active{transform:scale(.95)}
  .view-toggle button:focus-visible{outline:2px solid var(--primary);outline-offset:1px}

  /* ── Empty state ── */
  .empty-state{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:64px 20px;text-align:center}
  .empty-state h3{font-size:16px;color:var(--text);margin-bottom:6px;font-weight:500}
  .empty-state p{font-size:13px;color:var(--text-muted);max-width:340px}

  /* ── File grid ── */
  .file-grid{
    display:grid;grid-template-columns:repeat(auto-fill,minmax(170px,1fr));gap:12px;
  }
  .file-grid.list-view{
    display:flex!important;flex-direction:column!important;gap:0;
  }

  /* ── Grid card ── */
  .file-card{
    background:var(--surface);border:1px solid transparent;
    border-radius:var(--radius);padding:14px;position:relative;
    transition:all var(--transition);cursor:default;
    box-shadow:var(--shadow-sm);
  }
  .file-card:hover{border-color:var(--border);box-shadow:var(--shadow);background:#fcfcfc}
  .file-card:focus-within{box-shadow:0 0 0 2px var(--primary-ring)}
  .file-card .file-icon{display:flex;align-items:center;justify-content:center;font-size:28px;margin-bottom:10px}
  .file-card .file-name{
    font-size:13px;font-weight:500;white-space:nowrap;overflow:hidden;text-overflow:ellipsis
  }
  .file-card .file-meta{font-size:12px;color:var(--text-muted);margin-top:2px}
  .file-card .file-actions{
    position:absolute;top:8px;right:8px;display:none;gap:2px
  }
  .file-card:hover .file-actions{display:flex}
  .file-card .file-actions button{
    width:28px;height:28px;border:none;border-radius:4px;
    background:rgba(255,255,255,.92);cursor:pointer;
    display:flex;align-items:center;justify-content:center;
    font-size:13px;backdrop-filter:blur(4px);box-shadow:var(--shadow-sm);
    transition:all var(--transition);
  }
  .file-card .file-actions button:active{transform:scale(.9)}
  .file-card .file-actions .dl-btn:hover{background:var(--primary-light);color:var(--primary)}
  .file-card .file-actions .del-btn:hover{background:var(--danger-light);color:var(--danger)}
  .file-card.folder .file-icon{color:var(--primary)}
  .file-card.folder{cursor:pointer}
  .file-card.folder:hover{background:var(--primary-light);border-color:transparent}

  /* ── List row ── */
  .file-row{
    display:flex;align-items:center;gap:8px;
    border-bottom:1px solid var(--border-light);
    min-height:40px;width:100%;
  }
  .file-row:last-child{border-bottom:none}
  .file-row:hover{background:#fafafa}
  .file-row.folder{cursor:pointer}
  .file-row.folder:hover{background:var(--primary-light)}
  .file-row .file-num{
    width:28px;text-align:right;font-size:12px;color:var(--text-muted);
    flex-shrink:0;font-variant-numeric:tabular-nums
  }
  .file-row .file-icon{display:flex;align-items:center;justify-content:center;flex-shrink:0;width:20px}
  .file-row .file-name{flex:1;min-width:0;font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .file-row .file-meta{
    font-size:12px;color:var(--text-muted);white-space:nowrap;
    flex-shrink:0;text-align:right;font-variant-numeric:tabular-nums;
    min-width:64px;
  }
  .file-row .file-actions{display:flex;gap:1px;flex-shrink:0;margin-left:4px}
  .file-row .file-actions button{
    width:28px;height:28px;border:none;border-radius:4px;
    background:transparent;cursor:pointer;
    display:flex;align-items:center;justify-content:center;
    font-size:13px;transition:all var(--transition);
  }
  .file-row .file-actions button:active{transform:scale(.9)}
  .file-row .file-actions .dl-btn:hover{background:var(--primary-light);color:var(--primary)}
  .file-row .file-actions .del-btn:hover{background:var(--danger-light);color:var(--danger)}

  /* ── Modal ── */
  .modal-overlay{
    display:none;position:fixed;inset:0;background:rgba(15,23,42,.45);
    z-index:var(--z-modal);backdrop-filter:blur(6px);
    justify-content:center;align-items:center;
  }
  .modal-overlay.open{display:flex}
  .modal{
    background:var(--surface);border-radius:var(--radius);
    padding:24px;width:100%;max-width:440px;
    box-shadow:var(--shadow-lg);animation:modalIn .18s ease;
  }
  @keyframes modalIn{from{opacity:0;transform:scale(.96)translateY(6px)}}
  .modal h2{font-size:16px;font-weight:600;margin-bottom:4px}
  .modal p{font-size:13px;color:var(--text-secondary);margin-bottom:16px}
  .modal input[type="text"]{
    width:100%;padding:9px 12px;border:1px solid var(--border);
    border-radius:var(--radius-sm);font-size:14px;outline:none;
    transition:border var(--transition);margin-bottom:12px;
  }
  .modal input[type="text"]:focus{border-color:var(--primary);box-shadow:0 0 0 3px var(--primary-ring)}
  .modal .modal-actions{display:flex;gap:8px;justify-content:flex-end}
  .modal textarea{
    width:100%;min-height:160px;padding:9px 12px;border:1px solid var(--border);
    border-radius:var(--radius-sm);font-size:14px;outline:none;
    transition:border var(--transition);margin-bottom:12px;
    font-family:inherit;resize:vertical;line-height:1.6;
  }
  .modal textarea:focus{border-color:var(--primary);box-shadow:0 0 0 3px var(--primary-ring)}
  .modal .checkbox-label{
    display:flex;align-items:center;gap:8px;font-size:14px;
    color:var(--text-secondary);margin-bottom:12px;cursor:pointer;user-select:none;
  }
  .modal .checkbox-label input[type="checkbox"]{width:16px;height:16px;cursor:pointer}

  /* ── Preview modal ── */
  .modal-overlay.preview .modal{max-width:900px;padding:0;overflow:hidden}
  .preview-head{
    display:flex;align-items:center;gap:8px;padding:14px 20px;
    border-bottom:1px solid var(--border);font-size:14px;font-weight:500;
  }
  .preview-head .name{flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .preview-head .close{
    width:30px;height:30px;border:none;border-radius:4px;
    background:transparent;cursor:pointer;display:flex;align-items:center;justify-content:center;
    font-size:16px;color:var(--text-muted);transition:all var(--transition);
  }
  .preview-head .close:hover{background:var(--bg);color:var(--text)}
  .preview-body{max-height:75vh;overflow:auto;display:flex;align-items:center;justify-content:center;background:#fafafa}
  .preview-body img{max-width:100%;max-height:70vh;object-fit:contain;display:block}
  .preview-body pre{
    width:100%;padding:20px;font-family:'SF Mono','Fira Code','Cascadia Code',monospace;
    font-size:13px;line-height:1.6;white-space:pre-wrap;word-break:break-word;
    margin:0;background:var(--surface);color:var(--text);
  }
  .preview-foot{
    display:flex;align-items:center;justify-content:flex-end;gap:8px;
    padding:10px 20px;border-top:1px solid var(--border);font-size:13px;color:var(--text-muted);
  }

  /* ── Upload zone ── */
  .upload-zone{
    border:2px dashed var(--border);border-radius:var(--radius);
    padding:20px;text-align:center;cursor:pointer;
    transition:all var(--transition);margin-bottom:8px;
  }
  .upload-zone:hover,.upload-zone.dragover{border-color:var(--primary);background:var(--primary-light)}
  .upload-zone .icon{font-size:32px;margin-bottom:6px}
  .upload-zone p{font-size:13px;color:var(--text-secondary)}
  .upload-zone .hint{font-size:11px;color:var(--text-muted);margin-top:2px}

  /* ── Progress ── */
  .progress-bar{width:100%;height:4px;background:var(--border);border-radius:2px;overflow:hidden;margin:8px 0;display:none}
  .progress-bar.active{display:block}
  .progress-bar .fill{height:100%;background:var(--primary);border-radius:2px;transition:width .3s ease;width:0%}
  .progress-bar .fill.paused{background:#f59e0b}

  /* 下载进度条 (底部浮动) */
  .dl-progress{
    position:fixed;bottom:0;left:0;right:0;z-index:calc(var(--z-toast) - 1);
    background:var(--surface);border-top:1px solid var(--border);
    padding:14px 20px;display:none;box-shadow:0 -4px 20px rgba(0,0,0,.08);
    animation:slideUp .25s ease;
  }
  .dl-progress.active{display:block}
  @keyframes slideUp{from{transform:translateY(100%)}to{transform:translateY(0)}}
  .dl-progress .dl-info{display:flex;align-items:center;gap:12px;font-size:13px;margin-bottom:8px}
  .dl-progress .dl-info .name{flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:500}
  .dl-progress .dl-info .pct{flex-shrink:0;font-variant-numeric:tabular-nums;color:var(--text-muted);min-width:48px;text-align:right}
  .dl-progress .dl-info .cancel-btn{
    width:28px;height:28px;border:none;border-radius:4px;background:transparent;
    cursor:pointer;display:flex;align-items:center;justify-content:center;
    color:var(--text-muted);transition:all var(--transition);flex-shrink:0;
  }
  .dl-progress .dl-info .cancel-btn:hover{background:var(--danger-light);color:var(--danger)}
  .dl-progress .progress-bar{height:4px;margin:0}
  .dl-progress .progress-bar .fill{background:var(--primary)}
  .dl-progress .progress-bar .fill.done{background:var(--success)}

  /* ── Toast ── */
  .toast-container{position:fixed;bottom:20px;right:20px;z-index:var(--z-toast);display:flex;flex-direction:column;gap:6px;pointer-events:none}
  .toast{
    padding:10px 16px;border-radius:var(--radius-sm);font-size:13px;
    box-shadow:var(--shadow-lg);animation:toastIn .25s ease;
    display:flex;align-items:center;gap:8px;min-width:260px;max-width:380px;pointer-events:auto;
  }
  .toast.success{background:var(--success-light);color:#065f46;border-left:3px solid var(--success)}
  .toast.error{background:var(--danger-light);color:#991b1b;border-left:3px solid var(--danger)}
  .toast.info{background:var(--primary-light);color:#1e40af;border-left:3px solid var(--primary)}
  @keyframes toastIn{from{opacity:0;transform:translateY(10px)}}

  /* ── Responsive ── */
  .header-mobile{display:none;width:34px;height:34px;border:none;background:none;font-size:20px;cursor:pointer;border-radius:var(--radius-sm);color:var(--text-secondary);margin-right:6px;flex-shrink:0;align-items:center;justify-content:center}
  .header-mobile:hover{background:var(--bg)}
  .header-mobile:active{transform:scale(.92)}
  .header-mobile:focus-visible{outline:2px solid var(--primary);outline-offset:2px}
  .sidebar-backdrop{display:none}

  /* 平板 (768-1024px) */
  @media(max-width:1024px){
    .main{padding:20px 24px}
    .file-grid{grid-template-columns:repeat(auto-fill,minmax(150px,1fr))}
    .file-row .file-meta:last-of-type{display:none}
  }

  /* 手机 (<768px) */
  @media(max-width:768px){
    .header-mobile{display:flex}
    .sidebar{
      display:flex;position:fixed;top:var(--header-h);left:0;bottom:0;z-index:90;
      width:280px;box-shadow:var(--shadow-lg);
      transform:translateX(-100%);transition:transform .25s ease;
    }
    .sidebar.open{transform:translateX(0)}
    .sidebar-backdrop{
      display:none;position:fixed;inset:0;z-index:80;
      background:rgba(15,23,42,.3);backdrop-filter:blur(4px);
    }
    .sidebar.open ~ .sidebar-backdrop{display:block}
    .main{padding:12px 14px;overflow-x:hidden}
    .toolbar{gap:6px}
    .btn-sm{padding:5px 10px;font-size:12px}
    .file-grid{grid-template-columns:repeat(auto-fill,minmax(130px,1fr));gap:8px}
    .breadcrumb{font-size:12px;gap:2px;overflow-x:auto;flex-wrap:nowrap;-webkit-overflow-scrolling:touch}
    .breadcrumb a{padding:2px 6px;white-space:nowrap}
    .breadcrumb::-webkit-scrollbar{display:none}
    /* 列表视图: 隐藏序号和日期 */
    .file-row .file-num{display:none}
    .file-row .file-meta:last-of-type{display:none}
    .file-row .file-meta{min-width:50px}
    .file-row .file-actions button{width:32px;height:32px} /* 触摸友好 */
    .file-card .file-actions{display:flex;gap:4px;top:6px;right:6px}
    .file-card .file-actions button{width:32px;height:32px;background:var(--bg)}
    /* 模态框 */
    .modal{max-width:92vw;margin:0 10px;padding:20px}
    .modal-overlay.preview .modal{max-width:100vw;margin:0;border-radius:0;min-height:100vh}
    .preview-body{max-height:calc(100vh - 130px)}
    .preview-body img{max-height:calc(100vh - 130px)}
    .preview-body pre{padding:14px;font-size:12px}
    /* 空状态 */
    .empty-state{padding:40px 16px}
  }

  /* 小屏手机 (<420px) */
  @media(max-width:420px){
    .main{padding:10px 10px}
    .file-grid{grid-template-columns:repeat(auto-fill,minmax(110px,1fr));gap:6px}
    .file-card{padding:10px}
    .file-row .file-meta{min-width:40px;font-size:11px}
    .header-status{font-size:12px}
  }
</style>
</head>
<body>

<header class="header">
  <button class="header-mobile" id="mobileToggle" onclick="toggleSidebar()">☰</button>
  <div class="header-logo"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="var(--primary)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9z"/></svg>R2 Manager</div>
  <div class="header-status">
    <span class="dot" id="statusDot"></span><span id="statusText">就绪</span>
    <button class="header-refresh" onclick="refresh()" id="refreshBtn" title="刷新">
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/></svg>
    </button>
  </div>
</header>

<div class="layout">
  <aside class="sidebar" id="sidebar">
    <div class="sidebar-head"><span>存储桶</span><button class="sidebar-add" onclick="openModal('bucketModal')" title="新建存储桶"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg></button></div>
    <div class="bucket-list" id="bucketList">
      <div style="padding:24px 10px;text-align:center;color:var(--text-muted);font-size:13px">
        <div class="spinner"></div><div style="margin-top:8px">加载中...</div>
      </div>
    </div>
    <div class="sidebar-footer" id="sidebarFooter"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:middle;margin-right:4px"><path d="M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9z"/></svg>Cloudflare R2</div>
  </aside>
  <div class="sidebar-backdrop" onclick="toggleSidebar()"></div>

  <main class="main">
    <div id="content">
      <div class="empty-state">
        <div class="icon" style="margin-bottom:16px">
          <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" opacity=".5">
            <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/>
            <polyline points="3.27 6.96 12 12.01 20.73 6.96"/>
            <line x1="12" y1="22.08" x2="12" y2="12"/>
          </svg>
        </div>
        <p>在左侧选择存储桶开始浏览文件</p>
      </div>
    </div>
  </main>
</div>

<div class="modal-overlay" id="folderModal">
  <div class="modal">
    <h2><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:middle;margin-right:6px"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/></svg>新建文件夹</h2>
    <p>在当前目录创建新文件夹</p>
    <input type="text" id="folderName" placeholder="文件夹名称" autofocus
           onkeydown="if(event.key==='Enter')createFolder()">
    <div class="modal-actions">
      <button class="btn" onclick="closeModal('folderModal')">取消</button>
      <button class="btn btn-primary" onclick="createFolder()">创建</button>
    </div>
  </div>
</div>

<div class="modal-overlay" id="bucketModal">
  <div class="modal">
    <h2><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:middle;margin-right:6px"><ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M21 12c0 1.66-4 3-9 3s-9-1.34-9-3"/><path d="M3 5v14c0 1.66 4 3 9 3s9-1.34 9-3V5"/></svg>新建存储桶</h2>
    <p>创建新的 R2 存储桶</p>
    <input type="text" id="bucketName" placeholder="存储桶名称（3-63 字符，小写字母、数字、连字符）" autofocus
           onkeydown="if(event.key==='Enter')createBucket()">
    <div class="modal-actions">
      <button class="btn" onclick="closeModal('bucketModal')">取消</button>
      <button class="btn btn-primary" onclick="createBucket()">创建</button>
    </div>
  </div>
</div>

<div class="modal-overlay" id="uploadModal">
  <div class="modal">
    <h2><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:middle;margin-right:6px"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>上传文件</h2>
    <p>选择文件上传到当前目录</p>
    <div class="upload-zone" id="uploadZone"
         onclick="document.getElementById('fileInput').click()">
      <div class="icon"><svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="var(--text-muted)" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg></div>
      <p>点击选择或拖拽文件</p>
      <div class="hint">单文件最大 100MB</div>
    </div>
    <input type="file" id="fileInput" style="display:none" multiple
           onchange="onFilesSelected(event)">
    <div id="selectedFiles"></div>
    <div class="progress-bar" id="uploadProgress"><div class="fill" id="uploadProgressFill"></div></div>
    <div class="modal-actions">
      <button class="btn" onclick="closeModal('uploadModal')">取消</button>
      <button class="btn btn-primary" onclick="startUpload()" id="uploadBtn" disabled>上传</button>
    </div>
  </div>
</div>

<!-- Note Modal -->
<div class="modal-overlay" id="noteModal">
  <div class="modal">
    <h2>📝 新建记事</h2>
    <p>创建纯文本记事</p>
    <input type="text" id="noteName" placeholder="记事名称" autofocus
           onkeydown="if(event.key==='Enter')createNote()">
    <textarea id="noteContent" placeholder="输入记事内容..."></textarea>
    <label class="checkbox-label"><input type="checkbox" id="noteProtected"> 需要密码打开</label>
    <div class="modal-actions">
      <button class="btn" onclick="closeModal('noteModal')">取消</button>
      <button class="btn btn-primary" onclick="createNote()">创建</button>
    </div>
  </div>
</div>

<!-- Preview Modal -->
<div class="modal-overlay preview" id="previewModal">
  <div class="modal">
    <div class="preview-head">
      <span class="name" id="previewName">文件名</span>
      <button class="close" onclick="closePreview()">✕</button>
    </div>
    <div class="preview-body" id="previewBody">
      <div style="padding:40px;color:var(--text-muted)">加载中...</div>
    </div>
    <div class="preview-foot">
      <span id="previewInfo"></span>
      <button class="btn btn-sm" id="previewDownloadBtn" onclick="previewDownload()">⬇ 下载</button>
    </div>
  </div>
</div>

<div class="toast-container" id="toastContainer"></div>

<!-- 下载进度条 -->
<div class="dl-progress" id="dlProgress">
  <div class="dl-info">
    <span>⬇</span>
    <span class="name" id="dlName">下载中...</span>
    <span class="pct" id="dlPct">0%</span>
    <button class="cancel-btn" onclick="cancelDownload()" title="取消">✕</button>
  </div>
  <div class="progress-bar active"><div class="fill" id="dlFill"></div></div>
</div>

<script>
const state={buckets:[],currentBucket:null,currentPrefix:'',files:[],folders:[],viewMode:'list',selectedFiles:[]};

/* ── SVG 图标系统 ── */
const I={
  folder:'<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/></svg>',
  file:'<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>',
  image:'<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2" ry="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/></svg>',
  video:'<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="23 7 16 12 23 17 23 7"/><rect x="1" y="5" width="15" height="14" rx="2" ry="2"/></svg>',
  audio:'<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg>',
  archive:'<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="21 8 21 21 3 21 3 8"/><rect x="1" y="3" width="22" height="5"/><line x1="10" y1="12" x2="14" y2="12"/></svg>',
  code:'<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="16 18 22 12 16 6"/><polyline points="8 6 2 12 8 18"/></svg>',
  data:'<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M21 12c0 1.66-4 3-9 3s-9-1.34-9-3"/><path d="M3 5v14c0 1.66 4 3 9 3s9-1.34 9-3V5"/></svg>',
  doc:'<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/></svg>',
  download:'<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>',
  trash:'<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><line x1="10" y1="11" x2="10" y2="17"/><line x1="14" y1="11" x2="14" y2="17"/></svg>',
  upload:'<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>',
  bucket:'<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M21 12c0 1.66-4 3-9 3s-9-1.34-9-3"/><path d="M3 5v14c0 1.66 4 3 9 3s9-1.34 9-3V5"/></svg>',
  emptyFolder:'<svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" opacity=".5"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/></svg>',
  emptyBox:'<svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" opacity=".5"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/><polyline points="3.27 6.96 12 12.01 20.73 6.96"/><line x1="12" y1="22.08" x2="12" y2="12"/></svg>',
  eye:'<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>',
  note:'<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/><line x1="10" y1="9" x2="8" y2="9"/></svg>',
  lock:'<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>',
};

/* ── 文件类型 → 图标 映射 ── */
const fileIconMap={
  pdf:I.doc,doc:I.doc,docx:I.doc,xls:I.data,xlsx:I.data,
  png:I.image,jpg:I.image,jpeg:I.image,gif:I.image,svg:I.image,webp:I.image,
  mp4:I.video,mov:I.video,avi:I.video,
  mp3:I.audio,wav:I.audio,flac:I.audio,
  zip:I.archive,tar:I.archive,gz:I.archive,rar:I.archive,'7z':I.archive,
  js:I.code,ts:I.code,jsx:I.code,tsx:I.code,
  py:I.code,rb:I.code,go:I.code,rs:I.code,
  html:I.code,css:I.code,scss:I.code,less:I.code,
  json:I.data,yaml:I.data,yml:I.data,xml:I.data,
  md:I.doc,txt:I.file,csv:I.data,env:I.file,
  note:I.note,snote:I.lock,
};

async function api(path,opts={}){
  const r=await fetch(path,{headers:{'Content-Type':'application/json',...opts.headers},...opts});
  if(!r.ok){const d=await r.json().catch(()=>({error:\`HTTP \${r.status}\`}));throw new Error(d.error||\`请求失败: \${r.status}\`)}
  if(opts.raw)return r;return r.json()
}

function toast(msg,type='info'){
  const c=document.getElementById('toastContainer');
  const e=document.createElement('div');e.className=\`toast \${type}\`;e.textContent=msg;c.appendChild(e);
  setTimeout(()=>{e.style.opacity='0';e.style.transform='translateY(-8px)';e.style.transition='.25s ease'},2800);
  setTimeout(()=>e.remove(),3200);
}

function setStatus(text,type='ok'){
  const d=document.getElementById('statusDot'),l=document.getElementById('statusText');
  d.className='dot'+(type==='error'?' error':type==='loading'?' loading':'');
  l.textContent=text;
}

function openModal(id){document.getElementById(id).classList.add('open')}
function closeModal(id){document.getElementById(id).classList.remove('open')}
document.querySelectorAll('.modal-overlay').forEach(el=>{
  el.addEventListener('click',e=>{if(e.target===el)el.classList.remove('open')})
});

function toggleSidebar(){
  const s=document.getElementById('sidebar');
  s.classList.toggle('open');
  document.body.style.overflow=s.classList.contains('open')?'hidden':''
}

async function loadBuckets(){
  const list=document.getElementById('bucketList');
  list.innerHTML='<div style="padding:24px 10px;text-align:center;color:var(--text-muted);font-size:13px"><div class="spinner"></div><div style="margin-top:8px">加载中...</div></div>';
  setStatus('加载存储桶...','loading');
  try{
    const d=await api('/api/buckets');state.buckets=d.buckets||[];
    if(!state.buckets.length){
      list.innerHTML='<div style="padding:24px 10px;text-align:center;color:var(--text-muted);font-size:13px">暂无存储桶</div>';
      setStatus('就绪');return;
    }
    renderBuckets();setStatus(\`\${state.buckets.length} 个存储桶\`);
    if(state.currentBucket){
      if(!state.buckets.find(b=>b.name===state.currentBucket))selectBucket(state.buckets[0].name);else renderBuckets()
    }else selectBucket(state.buckets[0].name);
  }catch(e){
    list.innerHTML=\`<div style="padding:24px 10px;text-align:center;font-size:13px;color:var(--danger)">\${I.trash}<span style="margin-left:4px">\${e.message}</span></div>\`;
    setStatus('加载失败','error');toast(e.message,'error');
  }
}

function renderBuckets(){
  document.getElementById('bucketList').innerHTML=state.buckets.map(b=>\`
    <button class="bucket-item \${state.currentBucket===b.name?'active':''}" onclick="selectBucket('\${b.name}')">
      \${I.bucket}<span class="name">\${b.name}</span>
    </button>\`).join('');
}

function selectBucket(name){
  state.currentBucket=name;state.currentPrefix='';renderBuckets();loadFiles();
  const s=document.getElementById('sidebar');s.classList.remove('open');
  document.body.style.overflow='';
}

async function loadFiles(){
  if(!state.currentBucket)return;
  const c=document.getElementById('content');
  c.innerHTML='<div style="text-align:center;padding:60px 0"><div class="spinner"></div><p style="margin-top:12px;color:var(--text-muted)">加载中...</p></div>';
  setStatus('加载文件...','loading');
  try{
    const p=new URLSearchParams({bucket:state.currentBucket});
    if(state.currentPrefix)p.set('prefix',state.currentPrefix);
    const d=await api(\`/api/files?\${p}\`);state.files=d.files||[];state.folders=d.folders||[];
    renderContent();setStatus(\`\${state.folders.length} 文件夹, \${state.files.length} 文件\`);
  }catch(e){
    c.innerHTML=\`<div class="empty-state"><div class="icon" style="margin-bottom:12px">\${I.trash}</div><h3>加载失败</h3><p>\${e.message}</p><button class="btn btn-primary" onclick="loadFiles()" style="margin-top:12px">重试</button></div>\`;
    setStatus('加载失败','error');toast(e.message,'error');
  }
}

function renderContent(){
  const c=document.getElementById('content');
  const total=state.folders.length+state.files.length;
  const parts=state.currentPrefix?state.currentPrefix.replace(/\\/$/,'').split('/').filter(Boolean):[];
  let bc=\`<a onclick="selectBucket(state.currentBucket)">\${I.bucket}\${state.currentBucket}</a>\`;
  let acc='';
  parts.forEach((p,i)=>{acc+=p+'/';bc+=\` <span class="sep">›</span> \`;
    i===parts.length-1?bc+=\`<a class="current">\${I.folder}\${p}</a>\`:bc+=\`<a onclick="navigateTo('\${acc}')">\${I.folder}\${p}</a>\`});

  let h=\`<div class="breadcrumb">\${bc}</div><div class="toolbar">
    <button class="btn btn-primary btn-sm" onclick="openModal('folderModal')">\${I.folder}新建文件夹</button>
    <button class="btn btn-primary btn-sm" onclick="openModal('uploadModal')">\${I.upload}上传</button>
    <button class="btn btn-primary btn-sm" onclick="openModal('noteModal')">📝 新建记事</button>
    <div class="spacer"></div>
    <div class="view-toggle">
      <button class="\${state.viewMode==='grid'?'active':''}" onclick="setView('grid')" title="网格视图">⊞</button>
      <button class="\${state.viewMode==='list'?'active':''}" onclick="setView('list')" title="列表视图">☰</button>
    </div>
  </div>\`;

  if(!total){
    h+=\`<div class="empty-state"><div class="icon" style="margin-bottom:12px">\${I.emptyFolder}</div><h3>此目录为空</h3><p>点击"新建文件夹"创建目录，或"上传"添加文件</p></div>\`;
    c.innerHTML=h;return;
  }

  const gc=state.viewMode==='list'?'list-view':'';
  h+=\`<div class="file-grid \${gc}">\`;

  let rn=0;
  state.folders.forEach(f=>{
    const fp=state.currentPrefix+f.name+'/';
    if(state.viewMode==='list'){
      rn++;h+=\`<div class="file-row folder" onclick="navigateTo('\${fp}')">
        <span class="file-num">\${rn}</span><span class="file-icon">\${I.folder}</span>
        <span class="file-name" title="\${f.name}/">\${f.name}/</span>
        <span class="file-meta">文件夹</span><span class="file-actions"></span></div>\`;
    }else{
      h+=\`<div class="file-card folder" onclick="navigateTo('\${fp}')"><span class="file-icon">\${I.folder}</span>
        <div class="file-name">\${f.name}/</div><div class="file-meta">文件夹</div></div>\`;
    }
  });

  state.files.forEach(f=>{
    const ext=f.name.includes('.')?f.name.split('.').pop().toLowerCase():'';
    const icon=fileIconMap[ext]||I.file,size=formatSize(f.size),date=f.lastModified?new Date(f.lastModified).toLocaleDateString():'';
    const isNote=ext==='note'||ext==='snote';
    const canPreview=(previewableExts[ext]||isNote)?1:0;
    const clickHandler=canPreview?(isNote?\`openNote('\${state.currentBucket}','\${f.key}','\${ext}')\`:\`openPreview('\${state.currentBucket}','\${f.key}','\${ext}')\`):'';

    if(state.viewMode==='list'){
      rn++;h+=\`<div class="file-row"><span class="file-num">\${rn}</span><span class="file-icon">\${icon}</span>
        <span class="file-name" title="\${f.name}" \${canPreview?'style="cursor:pointer;color:var(--primary)"':''} onclick="event.stopPropagation();\${clickHandler}">\${f.name}</span><span class="file-meta">\${size}</span>
        <span class="file-meta">\${date}</span>
        <span class="file-actions"><button class="dl-btn" onclick="event.stopPropagation();downloadFile('\${state.currentBucket}','\${f.key}')" title="下载">\${I.download}</button>
        \${canPreview?'<button class="dl-btn" onclick="event.stopPropagation();'+clickHandler+'" title="查看">'+I.eye+'</button>':''}<button class="del-btn" onclick="event.stopPropagation();deleteFile('\${state.currentBucket}','\${f.key}')" title="删除">\${I.trash}</button></span></div>\`;
    }else{
      h+=\`<div class="file-card" \${canPreview?'onclick="'+clickHandler+'"':''}><div class="file-actions">
        <button class="dl-btn" onclick="event.stopPropagation();downloadFile('\${state.currentBucket}','\${f.key}')" title="下载">\${I.download}</button>
        \${canPreview?'<button class="dl-btn" onclick="event.stopPropagation();'+clickHandler+'" title="查看">'+I.eye+'</button>':''}<button class="del-btn" onclick="event.stopPropagation();deleteFile('\${state.currentBucket}','\${f.key}')" title="删除">\${I.trash}</button></div>
        <span class="file-icon">\${icon}</span><div class="file-name" title="\${f.name}" \${canPreview?'style="cursor:pointer;color:var(--primary)"':''}>\${canPreview?'<span onclick="event.stopPropagation();'+clickHandler+'">':''}\${f.name}\${canPreview?'</span>':''}</div>
        <div class="file-meta">\${size}</div></div>\`;
    }
  });

  h+='</div>';c.innerHTML=h;
}

function navigateTo(p){state.currentPrefix=p;loadFiles()}
function setView(m){state.viewMode=m;renderContent()}

function formatSize(bytes){
  if(!bytes)return'0 B';const u=['B','KB','MB','GB','TB'],i=Math.floor(Math.log(bytes)/Math.log(1024));
  return(bytes/Math.pow(1024,i)).toFixed(i>0?1:0)+' '+u[i]
}

function refresh(){
  const btn=document.getElementById('refreshBtn');btn.classList.add('spinning');
  state.currentBucket?loadFiles()&loadBuckets():loadBuckets();
  setTimeout(()=>btn.classList.remove('spinning'),1000);
}

let dlController=null;
function cancelDownload(){
  if(dlController){dlController.abort();dlController=null}
  document.getElementById('dlProgress').classList.remove('active');
}

async function downloadFile(bucket,key){
  const name=decodeURIComponent(key).split('/').pop()||'download';
  const url=\`/api/download?bucket=\${encodeURIComponent(bucket)}&key=\${encodeURIComponent(key)}\`;
  const bar=document.getElementById('dlProgress');
  const fill=document.getElementById('dlFill');
  const pct=document.getElementById('dlPct');
  const nameEl=document.getElementById('dlName');
  nameEl.textContent=name;fill.style.width='0%';pct.textContent='0%';
  fill.className='fill';bar.classList.add('active');

  dlController=new AbortController();
  try{
    const r=await fetch(url,{signal:dlController.signal});
    if(!r.ok){const d=await r.json().catch(()=>({error:'下载失败'}));throw new Error(d.error||'下载失败')}
    const total=parseInt(r.headers.get('Content-Length')||'0');
    const reader=r.body.getReader();
    const chunks=[];
    let received=0;

    while(true){
      const{done,value}=await reader.read();
      if(done)break;
      chunks.push(value);
      received+=value.length;
      if(total){
        const p=Math.round(received/total*100);
        fill.style.width=p+'%';pct.textContent=p+'%';
      }else{
        pct.textContent=formatSize(received);
      }
    }

    const blob=new Blob(chunks);
    if(blob.size===0)throw new Error('文件为空');
    fill.style.width='100%';pct.textContent='100%';
    fill.classList.add('done');

    const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;
    document.body.appendChild(a);a.click();document.body.removeChild(a);
    setTimeout(()=>URL.revokeObjectURL(a.href),1000);
    setTimeout(()=>bar.classList.remove('active'),1200);
    toast(\`✅ \${name} 下载完成\`,'success');
  }catch(e){
    if(e.name==='AbortError'){bar.classList.remove('active');toast('已取消下载','info');return}
    bar.classList.remove('active');
    toast(\`❌ 下载失败: \${e.message}\`,'error');
  }finally{dlController=null}
}

async function createFolder(){
  const inp=document.getElementById('folderName'),name=inp.value.trim();
  if(!name){toast('请输入文件夹名称','error');return}
  if(state.folders.some(f=>f.name===name)){toast('文件夹已存在','error');return}
  try{
    await api('/api/folder',{method:'POST',body:JSON.stringify({bucket:state.currentBucket,prefix:state.currentPrefix+name})});
    toast(\`📁 文件夹 "\${name}" 已创建\`,'success');closeModal('folderModal');inp.value='';loadFiles();
  }catch(e){toast(\`❌ 创建失败: \${e.message}\`,'error')}
}

async function createBucket(){
  const inp=document.getElementById('bucketName'),name=inp.value.trim();
  if(!name){toast('请输入存储桶名称','error');return}
  if(state.buckets.some(b=>b.name===name)){toast('存储桶已存在','error');return}
  try{
    await api('/api/bucket',{method:'POST',body:JSON.stringify({name})});
    toast(\`🪣 存储桶 "\${name}" 已创建\`,'success');closeModal('bucketModal');inp.value='';
    await loadBuckets();selectBucket(name);
  }catch(e){toast(\`❌ 创建失败: \${e.message}\`,'error')}
}

async function createNote(){
  const nameInp=document.getElementById('noteName'),name=nameInp.value.trim();
  const content=document.getElementById('noteContent').value;
  const isProtected=document.getElementById('noteProtected').checked;
  if(!name){toast('请输入记事名称','error');return}
  if(!content.trim()){toast('请输入记事内容','error');return}
  const ext=isProtected?'.snote':'.note';
  const key=state.currentPrefix+name+ext;
  try{
    await api('/api/note',{method:'POST',body:JSON.stringify({bucket:state.currentBucket,key,content,protected:isProtected})});
    toast(\`📝 记事 "\${name}" 已创建\`,'success');closeModal('noteModal');
    nameInp.value='';document.getElementById('noteContent').value='';
    document.getElementById('noteProtected').checked=false;loadFiles();
  }catch(e){toast(\`❌ 创建失败: \${e.message}\`,'error')}
}

let pendingFiles=[];
function onFilesSelected(e){pendingFiles=Array.from(e.target.files);updateUploadUI()}
const uploadZone=document.getElementById('uploadZone');
uploadZone.addEventListener('dragover',e=>{e.preventDefault();uploadZone.classList.add('dragover')});
uploadZone.addEventListener('dragleave',()=>{uploadZone.classList.remove('dragover')});
uploadZone.addEventListener('drop',e=>{e.preventDefault();uploadZone.classList.remove('dragover');pendingFiles=Array.from(e.dataTransfer.files);updateUploadUI()});

function updateUploadUI(){
  const c=document.getElementById('selectedFiles'),btn=document.getElementById('uploadBtn');
  if(!pendingFiles.length){c.innerHTML='';btn.disabled=true;return}
  btn.disabled=false;
  c.innerHTML=pendingFiles.map((f,i)=>'<div style="display:flex;align-items:center;gap:8px;padding:6px 0;border-bottom:1px solid var(--border);font-size:13px"><span style="flex-shrink:0">'+I.file+'</span><span style="flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">'+f.name+'</span><span style="color:var(--text-muted);flex-shrink:0">'+formatSize(f.size)+'</span><button onclick="removeFile('+i+')" style="border:none;background:none;cursor:pointer;color:var(--danger);padding:2px">✕</button></div>').join('');
}

function removeFile(i){pendingFiles.splice(i,1);updateUploadUI();if(!pendingFiles.length)document.getElementById('fileInput').value=''}

async function startUpload(){
  if(!pendingFiles.length)return;
  const pb=document.getElementById('uploadProgress'),pf=document.getElementById('uploadProgressFill'),btn=document.getElementById('uploadBtn');
  pb.classList.add('active');btn.disabled=true;
  let done=0,total=pendingFiles.length,errs=[];
  for(const file of pendingFiles){
    const key=state.currentPrefix+file.name;
    try{
      setStatus(\`上传中: \${file.name}\`,'loading');
      const data=new FormData();data.append('file',file);data.append('bucket',state.currentBucket);data.append('key',key);
      // 使用 XMLHttpRequest 追踪上传进度
      await new Promise((resolve,reject)=>{
        const xhr=new XMLHttpRequest();
        xhr.upload.onprogress=e=>{
          if(e.lengthComputable){
            const filePct=e.loaded/e.total*.9; // 当前文件占 90%，跨文件进度占 10%
            const overallPct=Math.round((done/total*100)+(filePct/total*90));
            pf.style.width=overallPct+'%';
          }
        };
        xhr.onload=()=>{
          if(xhr.status>=200&&xhr.status<300)resolve();else reject(new Error('上传失败'));
        };
        xhr.onerror=()=>reject(new Error('网络错误'));
        xhr.open('POST','/api/upload');
        xhr.send(data);
      });
      done++;
      pf.style.width=Math.round(done/total*100)+'%';
      toast(\`✅ \${file.name} 上传成功\`,'success');
    }catch(e){errs.push(\`\${file.name}: \${e.message}\`);toast(\`❌ \${file.name} 上传失败\`,'error')}
  }
  pb.classList.remove('active');pf.style.width='0%';btn.disabled=false;
  pendingFiles=[];document.getElementById('fileInput').value='';updateUploadUI();
  if(!errs.length){toast(\`🎉 全部 \${done} 个文件上传完成\`,'success');closeModal('uploadModal')}
  else{toast(\`上传完成 \${done} 个，\${errs.length} 个失败\`,errs.length===done?'error':'info')}
  setStatus('就绪');loadFiles();
}

async function deleteFile(bucket,key){
  const name=decodeURIComponent(key).split('/').pop()||key;
  if(!confirm(\`确定要删除 "\${name}" 吗？此操作不可撤销。\`))return;
  try{
    await api('/api/file',{method:'DELETE',body:JSON.stringify({bucket,key})});
    toast(\`🗑️ \${name} 已删除\`,'success');loadFiles();
  }catch(e){toast(\`❌ 删除失败: \${e.message}\`,'error')}
}

/* ── 预览查看 ── */
const previewableExts={png:1,jpg:1,jpeg:1,gif:1,svg:1,webp:1,bmp:1,ico:1,txt:1,md:1,json:1,yaml:1,yml:1,xml:1,log:1,env:1,cfg:1,ini:1};
let previewState={};

function closePreview(){document.getElementById('previewModal').classList.remove('open')}

function previewDownload(){
  if(previewState.bucket&&previewState.key)downloadFile(previewState.bucket,previewState.key)
}

async function openPreview(bucket,key,ext){
  const modal=document.getElementById('previewModal'),body=document.getElementById('previewBody');
  const nameEl=document.getElementById('previewName'),infoEl=document.getElementById('previewInfo');
  const name=decodeURIComponent(key).split('/').pop()||key;
  previewState={bucket,key};
  nameEl.textContent=name;infoEl.textContent=ext.toUpperCase()+' 文件';
  body.innerHTML='<div style="padding:40px;color:var(--text-muted);text-align:center"><div class="spinner"></div><div style="margin-top:12px">加载中...</div></div>';
  modal.classList.add('open');

  const isImage=ext==='png'||ext==='jpg'||ext==='jpeg'||ext==='gif'||ext==='svg'||ext==='webp'||ext==='bmp'||ext==='ico';

  if(isImage){
    const url=\`/api/download?bucket=\${encodeURIComponent(bucket)}&key=\${encodeURIComponent(key)}\`;
    body.innerHTML=\`<img src="\${url}" alt="\${name}" onerror="this.parentElement.innerHTML='<div style=\\'padding:40px;color:var(--text-muted);text-align:center\\'>加载图片失败</div>'">\`;
    return;
  }

  // 文本类文件: txt, md, json, yaml, xml, log, env, cfg, ini
  try{
    const url=\`/api/download?bucket=\${encodeURIComponent(bucket)}&key=\${encodeURIComponent(key)}\`;
    const r=await fetch(url);
    if(!r.ok)throw new Error('加载失败');
    const text=await r.text();
    body.innerHTML=\`<pre>\${escapeHtml(text)}\</pre>\`;
    infoEl.textContent=\`\${ext.toUpperCase()} · \${formatSize(text.length)} (\${(text.split('\\n').length)} 行)\`;
  }catch(e){
    body.innerHTML=\`<div style="padding:40px;color:var(--danger);text-align:center">加载失败: \${e.message}</div>\`;
  }
}

function escapeHtml(s){
  return s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;')
}

let noteState={};
async function openNote(bucket,key,ext){
  const modal=document.getElementById('previewModal'),body=document.getElementById('previewBody');
  const nameEl=document.getElementById('previewName'),infoEl=document.getElementById('previewInfo');
  const dlBtn=document.getElementById('previewDownloadBtn');
  const name=decodeURIComponent(key).split('/').pop()||key;
  noteState={bucket,key,ext};previewState={bucket,key};
  nameEl.textContent=name;
  dlBtn.style.display=ext==='snote'?'none':'';
  if(ext==='snote'){
    infoEl.textContent='🔐 需要密码';
    body.innerHTML='<div style="padding:30px;text-align:center"><div style="margin-bottom:16px;font-size:14px;color:var(--text-secondary)">🔒 此记事需要密码打开</div><input type="password" id="notePwdInput" placeholder="输入密码" autofocus style="width:220px;padding:9px 12px;border:1px solid var(--border);border-radius:var(--radius-sm);font-size:14px;outline:none;text-align:center" onkeydown="if(event.key===\\'Enter\\')verifyNotePassword()"><div style="margin-top:12px"><button class="btn btn-primary" onclick="verifyNotePassword()">确认</button></div></div>';
    modal.classList.add('open');
    setTimeout(()=>document.getElementById('notePwdInput').focus(),100);
  }else{
    infoEl.textContent='📝 记事';
    body.innerHTML='<div style="padding:40px;color:var(--text-muted);text-align:center"><div class="spinner"></div><div style="margin-top:12px">加载中...</div></div>';
    modal.classList.add('open');
    await loadNoteContent();
  }
}
async function loadNoteContent(password){
  const p=new URLSearchParams({bucket:noteState.bucket,key:noteState.key});
  if(password)p.set('password',password);
  try{
    const d=await api(\`/api/note?\${p}\`);
    const body=document.getElementById('previewBody'),infoEl=document.getElementById('previewInfo');
    body.innerHTML=\`<pre>\${escapeHtml(d.content)}</pre>\`;
    infoEl.textContent=\`📝 记事 · \${formatSize(d.content.length)} (\${d.content.split('\\n').length} 行)\`;
  }catch(e){
    toast(\`❌ \${e.message}\`,'error');
    if(noteState.ext==='snote'){const pi=document.getElementById('notePwdInput');if(pi)pi.value=''}
  }
}
async function verifyNotePassword(){
  const pwd=document.getElementById('notePwdInput').value;
  if(!pwd){toast('请输入密码','error');return}
  await loadNoteContent(pwd);
}

loadBuckets();
</script>
</body>
</html>`;

// ============================================================
// Worker 入口
// ============================================================
export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const path = url.pathname;
    const origin = request.headers.get('Origin') || '*';
    const method = request.method;

    // 预检请求
    if (method === 'OPTIONS') {
      return new Response(null, { headers: corsHeaders(origin) });
    }

    try {
      // 前端页面
      if (path === '/' || path === '/index.html') {
        return new Response(HTML_TEMPLATE, {
          headers: {
            'Content-Type': 'text/html; charset=utf-8',
            'Cache-Control': 'no-cache',
            ...corsHeaders(origin),
          },
        });
      }

      // API 路由
      const s3 = createS3Client(env);

      // GET /api/buckets - 列出所有存储桶
      if (path === '/api/buckets' && method === 'GET') {
        const buckets = await s3.listBuckets();
        return jsonResponse({ buckets }, 200, origin);
      }

      // POST /api/bucket - 新建存储桶
      if (path === '/api/bucket' && method === 'POST') {
        const body = await request.json();
        const { name } = body;
        if (!name) return errorResponse('缺少 name 参数', 400, origin);
        if (!/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(name)) {
          return errorResponse('存储桶名称无效（3-63 字符，仅小写字母、数字、连字符，须以字母或数字开头和结尾）', 400, origin);
        }
        await s3.createBucket(name);
        return jsonResponse({ success: true }, 200, origin);
      }

      // GET /api/files - 列出存储桶中的文件和文件夹
      if (path === '/api/files' && method === 'GET') {
        const bucket = url.searchParams.get('bucket');
        const prefix = url.searchParams.get('prefix') || '';
        if (!bucket) return errorResponse('缺少 bucket 参数', 400, origin);
        const result = await s3.listObjects(bucket, { prefix });
        return jsonResponse(result, 200, origin);
      }

      // POST /api/folder - 新建文件夹
      if (path === '/api/folder' && method === 'POST') {
        const body = await request.json();
        const { bucket, prefix } = body;
        if (!bucket || !prefix) return errorResponse('缺少 bucket 或 prefix', 400, origin);
        await s3.createFolder(bucket, prefix);
        return jsonResponse({ success: true }, 200, origin);
      }

      // POST /api/upload - 上传文件
      if (path === '/api/upload' && method === 'POST') {
        const formData = await request.formData();
        const file = formData.get('file');
        const bucket = formData.get('bucket');
        const key = formData.get('key');

        if (!file || !bucket || !key) {
          return errorResponse('缺少 file/bucket/key 参数', 400, origin);
        }

        if (file.size > MAX_UPLOAD_SIZE) {
          return errorResponse('文件大小超过 100MB 限制', 400, origin);
        }

        const arrayBuffer = await file.arrayBuffer();
        const contentType = file.type || 'application/octet-stream';
        await s3.uploadFile(bucket, key, arrayBuffer, contentType);
        return jsonResponse({ success: true, size: file.size }, 200, origin);
      }

      // POST /api/note - 创建记事
      if (path === '/api/note' && method === 'POST') {
        const body = await request.json();
        const { bucket, key, content, protected: isProtected } = body;
        if (!bucket || !key) return errorResponse('缺少 bucket 或 key', 400, origin);
        if (content === undefined || content === null) return errorResponse('缺少 content', 400, origin);
        if (content.length > 1024 * 1024) return errorResponse('记事内容过大（限制 1MB）', 400, origin);
        if (isProtected && !env.NOTE_PASSWORD) {
          return errorResponse('未配置记事密码，请设置 NOTE_PASSWORD 环境变量', 400, origin);
        }
        await s3.uploadFile(bucket, key, content, 'text/plain');
        return jsonResponse({ success: true }, 200, origin);
      }

      // GET /api/download - 下载文件
      if (path === '/api/download' && method === 'GET') {
        const bucket = url.searchParams.get('bucket');
        const key = url.searchParams.get('key');
        if (!bucket || !key) return errorResponse('缺少 bucket 或 key 参数', 400, origin);
        if (key.endsWith('.snote')) {
          return errorResponse('此记事需要密码访问，请通过记事查看功能打开', 403, origin);
        }

        const response = await s3.downloadFile(bucket, key);
        const fileName = key.split('/').pop() || 'download';

        // 转发 R2 响应
        const responseHeaders = new Headers(response.headers);
        responseHeaders.set('Content-Disposition', `attachment; filename="${encodeURIComponent(fileName)}"`);
        responseHeaders.set('Cache-Control', 'public, max-age=3600');

        return new Response(response.body, {
          status: response.status,
          headers: responseHeaders,
        });
      }

      // GET /api/note - 查看记事
      if (path === '/api/note' && method === 'GET') {
        const bucket = url.searchParams.get('bucket');
        const key = url.searchParams.get('key');
        const password = url.searchParams.get('password');
        if (!bucket || !key) return errorResponse('缺少 bucket 或 key', 400, origin);
        const isProtected = key.endsWith('.snote');
        if (isProtected) {
          if (!env.NOTE_PASSWORD) return errorResponse('未配置记事密码', 500, origin);
          if (!password || password !== env.NOTE_PASSWORD) return errorResponse('密码错误', 403, origin);
        }
        const response = await s3.downloadFile(bucket, key);
        const text = await response.text();
        return jsonResponse({ content: text, protected: isProtected }, 200, origin);
      }

      // DELETE /api/file - 删除文件
      if (path === '/api/file' && method === 'DELETE') {
        const body = await request.json();
        const { bucket, key } = body;
        if (!bucket || !key) return errorResponse('缺少 bucket 或 key 参数', 400, origin);
        await s3.deleteFile(bucket, key);
        return jsonResponse({ success: true }, 200, origin);
      }

      // 404
      return new Response('Not Found', {
        status: 404,
        headers: { ...corsHeaders(origin), 'Content-Type': 'text/plain' },
      });

    } catch (err) {
      console.error('Worker error:', err.message);
      return errorResponse(err.message, 500, origin);
    }
  },
};
