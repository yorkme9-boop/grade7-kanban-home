#!/usr/bin/env node
'use strict';

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const crypto = require('crypto');
const { execFileSync } = require('child_process');
const { buildHtml } = require('./build');

const ROOT = path.resolve(__dirname, '..');
const SRC_HTML = path.join(ROOT, 'index.src.html');
const DIST_HTML = path.join(ROOT, 'index.html');
const SCRATCH = path.join(ROOT, 'scratch');
const WORK_DIR = path.join(SCRATCH, 'apk-build');

const SDK_ROOT = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT || '/opt/android-sdk';
const BUILD_TOOLS = path.join(SDK_ROOT, 'build-tools', '35.0.0');
const ANDROID_JAR = path.join(SDK_ROOT, 'platforms', 'android-34', 'android.jar');
const AAPT2 = path.join(BUILD_TOOLS, 'aapt2');
const D8 = path.join(BUILD_TOOLS, 'd8');
const ZIPALIGN = path.join(BUILD_TOOLS, 'zipalign');
const APKSIGNER = path.join(BUILD_TOOLS, 'apksigner');

const PKG_NAME = 'com.yorkme9.grade7kanban';
const APP_LABEL = '七年级攻坚看台';

function run(cmd, args, opts = {}) {
  return execFileSync(cmd, args, { stdio: 'pipe', encoding: 'utf8', ...opts });
}

function parseVersion() {
  const src = fs.readFileSync(SRC_HTML, 'utf8');
  const m = src.match(/<title>[^<]*?V(\d+)\.(\d+)(?:\.(\d+))?[^<]*<\/title>/i);
  const maj = m ? Number(m[1]) : 2;
  const min = m ? Number(m[2]) : 6;
  const pat = m && m[3] != null ? Number(m[3]) : 0;
  return {
    versionName: `${maj}.${min}.${pat}`,
    versionCode: maj * 100 + min * 10 + pat,
  };
}

function ensureDistHtml() {
  const src = fs.readFileSync(SRC_HTML, 'utf8');
  const expected = buildHtml(src);
  const cur = fs.existsSync(DIST_HTML) ? fs.readFileSync(DIST_HTML, 'utf8') : '';
  if (cur !== expected) {
    fs.writeFileSync(DIST_HTML, expected, 'utf8');
    console.log('[1/7] Rebuilt index.html from index.src.html');
  } else {
    console.log('[1/7] Verified index.html matches index.src.html');
  }
}

// Pure Node PNG encoder (RGBA 8-bit) with CRC32
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    t[i] = c >>> 0;
  }
  return t;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const tag = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([tag, data])), 0);
  return Buffer.concat([len, tag, data, crc]);
}

function encodePng(width, height, rgba) {
  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0;
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  return Buffer.concat([
    sig,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function inRoundRect(x, y, rx, ry, rw, rh, rad) {
  const cx = Math.max(rx + rad, Math.min(rx + rw - rad, x));
  const cy = Math.max(ry + rad, Math.min(ry + rh - rad, y));
  return Math.hypot(x - cx, y - cy) <= rad;
}

function distToSeg(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

function generateLauncherPng(size = 192) {
  const ss = 2; // 2x supersampling for crisp edges
  const S = size * ss;
  const rgba = Buffer.alloc(size * size * 4);
  const pad = S * 0.04;
  const rad = S * 0.22;

  function sample(x, y) {
    if (!inRoundRect(x, y, pad, pad, S - pad * 2, S - pad * 2, rad)) {
      return [0, 0, 0, 0];
    }
    const t = Math.max(0, Math.min(1, (x * 0.35 + y * 0.65) / S));
    let r = Math.round(10 * (1 - t) + 0 * t);
    let g = Math.round(132 * (1 - t) + 102 * t);
    let b = Math.round(255 * (1 - t) + 204 * t);

    // Subtle white inner kanban card
    const card = inRoundRect(x, y, S * 0.2, S * 0.22, S * 0.6, S * 0.56, S * 0.09);
    if (card) {
      r = 255; g = 255; b = 255;
      // Top mini header pill bar
      if (inRoundRect(x, y, S * 0.28, S * 0.30, S * 0.24, S * 0.055, S * 0.028)) {
        r = 0; g = 113; b = 227;
      } else if (inRoundRect(x, y, S * 0.28, S * 0.42, S * 0.16, S * 0.045, S * 0.022)) {
        r = 180; g = 212; b = 248;
      } else if (inRoundRect(x, y, S * 0.28, S * 0.52, S * 0.20, S * 0.045, S * 0.022)) {
        r = 180; g = 212; b = 248;
      } else if (inRoundRect(x, y, S * 0.28, S * 0.62, S * 0.14, S * 0.045, S * 0.022)) {
        r = 180; g = 212; b = 248;
      }
      // Green check badge at bottom-right of card
      const bx = S * 0.62;
      const by = S * 0.56;
      const br = S * 0.13;
      if (Math.hypot(x - bx, y - by) <= br) {
        const d1 = distToSeg(x, y, bx - br * 0.42, by + br * 0.02, bx - br * 0.10, by + br * 0.34);
        const d2 = distToSeg(x, y, bx - br * 0.10, by + br * 0.34, bx + br * 0.45, by - br * 0.28);
        if (Math.min(d1, d2) <= br * 0.18) {
          r = 255; g = 255; b = 255;
        } else {
          r = 36; g = 138; b = 61;
        }
      }
    }
    return [r, g, b, 255];
  }

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let ar = 0, ag = 0, ab = 0, aa = 0;
      for (let dy = 0; dy < ss; dy++) {
        for (let dx = 0; dx < ss; dx++) {
          const [r, g, b, a] = sample(x * ss + dx + 0.5, y * ss + dy + 0.5);
          ar += r * a; ag += g * a; ab += b * a; aa += a;
        }
      }
      const idx = (y * size + x) * 4;
      const outA = Math.round(aa / (ss * ss));
      if (aa > 0) {
        rgba[idx] = Math.round(ar / aa);
        rgba[idx + 1] = Math.round(ag / aa);
        rgba[idx + 2] = Math.round(ab / aa);
      }
      rgba[idx + 3] = outA;
    }
  }
  return encodePng(size, size, rgba);
}

function buildInjectedJs() {
  // Single self-contained script injected on page finish to bridge APK native capabilities
  return `(function(){
  if (window.__g7kApkReady) return;
  window.__g7kApkReady = true;
  var bridge = window.AndroidBridge;
  if (!bridge) return;

  // 1) Bridge window.print to native A4 landscape PrintManager
  window.print = function() {
    try { bridge.printPage(document.title || '本周计划表'); } catch (e) {}
  };

  // 2) Capture blob downloads (<a download> + URL.createObjectURL) for native save
  var blobMap = Object.create(null);
  var origCreate = URL.createObjectURL;
  var origRevoke = URL.revokeObjectURL;
  if (origCreate) {
    URL.createObjectURL = function(obj) {
      var u = origCreate.call(URL, obj);
      if (obj && typeof obj.size === 'number') {
        blobMap[u] = obj;
      }
      return u;
    };
  }
  if (origRevoke) {
    URL.revokeObjectURL = function(u) {
      setTimeout(function() {
        delete blobMap[u];
        try { origRevoke.call(URL, u); } catch (e) {}
      }, 4000);
    };
  }
  document.addEventListener('click', function(ev) {
    var el = ev.target;
    while (el && el.tagName !== 'A') el = el.parentElement;
    if (!el || !el.hasAttribute('download')) return;
    var href = el.getAttribute('href') || '';
    if (href.indexOf('blob:') !== 0) return;
    var blob = blobMap[href];
    if (!blob) return;
    ev.preventDefault();
    ev.stopPropagation();
    var fname = el.getAttribute('download') || 'grade7_kanban_backup.json';
    var fr = new FileReader();
    fr.onload = function() {
      try { bridge.saveBase64File(fname, blob.type || 'application/octet-stream', String(fr.result || '')); } catch (e) {}
    };
    fr.readAsDataURL(blob);
  }, true);

  // 3) Keep tablet awake during Focus Timer countdown
  function syncAwake() {
    var fo = document.getElementById('focus-overlay');
    var on = !!(fo && !fo.classList.contains('hidden'));
    try { bridge.setKeepScreenOn(on); } catch (e) {}
  }
  var foEl = document.getElementById('focus-overlay');
  if (foEl && window.MutationObserver) {
    new MutationObserver(syncAwake).observe(foEl, { attributes: true, attributeFilter: ['class'] });
  }
  syncAwake();
})();`;
}

function writeProjectFiles(versionName, versionCode) {
  fs.rmSync(WORK_DIR, { recursive: true, force: true });
  const resDir = path.join(WORK_DIR, 'res');
  const assetsDir = path.join(WORK_DIR, 'assets');
  const pkgPath = path.join(WORK_DIR, 'src', ...PKG_NAME.split('.'));
  const dirs = [
    path.join(resDir, 'values'),
    path.join(resDir, 'drawable'),
    path.join(resDir, 'mipmap-xxhdpi'),
    path.join(resDir, 'mipmap-anydpi-v26'),
    assetsDir,
    pkgPath,
    path.join(WORK_DIR, 'gen'),
    path.join(WORK_DIR, 'classes'),
    path.join(WORK_DIR, 'dex'),
  ];
  dirs.forEach(d => fs.mkdirSync(d, { recursive: true }));

  fs.copyFileSync(DIST_HTML, path.join(assetsDir, 'index.html'));
  fs.writeFileSync(path.join(resDir, 'mipmap-xxhdpi', 'ic_launcher.png'), generateLauncherPng(192));

  fs.writeFileSync(path.join(resDir, 'values', 'colors.xml'), `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <color name="ic_launcher_bg">#0071E3</color>
    <color name="surface_bg">#F5F5F7</color>
</resources>
`);

  fs.writeFileSync(path.join(resDir, 'values', 'styles.xml'), `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <style name="AppTheme" parent="@android:style/Theme.DeviceDefault.Light.NoActionBar">
        <item name="android:windowBackground">@color/surface_bg</item>
        <item name="android:statusBarColor">@color/surface_bg</item>
        <item name="android:navigationBarColor">@color/surface_bg</item>
        <item name="android:windowLightStatusBar">true</item>
    </style>
</resources>
`);

  fs.writeFileSync(path.join(resDir, 'drawable', 'ic_launcher_fg.xml'), `<?xml version="1.0" encoding="utf-8"?>
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="108dp"
    android:height="108dp"
    android:viewportWidth="108"
    android:viewportHeight="108">
    <path
        android:fillColor="#FFFFFF"
        android:pathData="M31,29h46a8,8 0 0 1 8,8v34a8,8 0 0 1 -8,8h-46a8,8 0 0 1 -8,-8v-34a8,8 0 0 1 8,-8z"/>
    <path
        android:fillColor="#0071E3"
        android:pathData="M33,38h20a2.5,2.5 0 0 1 0,5h-20a2.5,2.5 0 0 1 0,-5z"/>
    <path
        android:fillColor="#B4D4F8"
        android:pathData="M33,48h14a2.2,2.2 0 0 1 0,4.4h-14a2.2,2.2 0 0 1 0,-4.4z"/>
    <path
        android:fillColor="#B4D4F8"
        android:pathData="M33,57h17a2.2,2.2 0 0 1 0,4.4h-17a2.2,2.2 0 0 1 0,-4.4z"/>
    <path
        android:fillColor="#B4D4F8"
        android:pathData="M33,66h11a2.2,2.2 0 0 1 0,4.4h-11a2.2,2.2 0 0 1 0,-4.4z"/>
    <path
        android:fillColor="#248A3D"
        android:pathData="M65,48a12,12 0 1 1 0,24a12,12 0 1 1 0,-24z"/>
    <path
        android:fillColor="#00000000"
        android:strokeColor="#FFFFFF"
        android:strokeWidth="3.4"
        android:strokeLineCap="round"
        android:strokeLineJoin="round"
        android:pathData="M59.5,60l3.8,3.8l7.2,-7.6"/>
</vector>
`);

  fs.writeFileSync(path.join(resDir, 'mipmap-anydpi-v26', 'ic_launcher.xml'), `<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@color/ic_launcher_bg"/>
    <foreground android:drawable="@drawable/ic_launcher_fg"/>
</adaptive-icon>
`);

  fs.writeFileSync(path.join(WORK_DIR, 'AndroidManifest.xml'), `<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android"
    package="${PKG_NAME}"
    android:versionCode="${versionCode}"
    android:versionName="${versionName}">
    <uses-sdk android:minSdkVersion="24" android:targetSdkVersion="34" />
    <uses-permission android:name="android.permission.INTERNET" />
    <uses-permission android:name="android.permission.ACCESS_NETWORK_STATE" />
    <application
        android:label="${APP_LABEL}"
        android:icon="@mipmap/ic_launcher"
        android:roundIcon="@mipmap/ic_launcher"
        android:theme="@style/AppTheme"
        android:hardwareAccelerated="true"
        android:resizeableActivity="true"
        android:usesCleartextTraffic="false"
        android:allowBackup="true">
        <activity
            android:name=".MainActivity"
            android:exported="true"
            android:launchMode="singleTask"
            android:windowSoftInputMode="adjustResize"
            android:configChanges="orientation|screenSize|screenLayout|smallestScreenSize|keyboard|keyboardHidden|uiMode|density">
            <intent-filter>
                <action android:name="android.intent.action.MAIN" />
                <category android:name="android.intent.category.LAUNCHER" />
            </intent-filter>
        </activity>
    </application>
</manifest>
`);

  const injectedJsLiteral = JSON.stringify(buildInjectedJs());
  fs.writeFileSync(path.join(pkgPath, 'MainActivity.java'), `package ${PKG_NAME};

import android.app.Activity;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ActivityInfo;
import android.content.res.Configuration;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.print.PrintAttributes;
import android.print.PrintDocumentAdapter;
import android.print.PrintManager;
import android.provider.MediaStore;
import android.util.Base64;
import android.view.View;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

import java.io.OutputStream;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;

public class MainActivity extends Activity {
    private static final int REQ_FILE_CHOOSER = 1001;
    private static final int REQ_SAVE_LEGACY = 1002;
    private static final String ASSET_URL = "file:///android_asset/index.html";
    private static final String INJECT_JS = ${injectedJsLiteral};

    private WebView webView;
    private ValueCallback<Uri[]> fileCallback;
    private byte[] pendingSaveBytes;
    private String pendingSaveMime;
    private boolean pendingShareAfterSave;
    private long lastBackPressMs = 0L;

    @Override
    @SuppressWarnings({"SetJavaScriptEnabled", "deprecation"})
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        if (Build.VERSION.SDK_INT >= 27) {
            View decor = getWindow().getDecorView();
            int flags = decor.getSystemUiVisibility();
            flags |= View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
            decor.setSystemUiVisibility(flags);
        }

        webView = new WebView(this);
        webView.setBackgroundColor(0xFFF5F5F7);

        WebSettings s = webView.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setAllowFileAccess(true);
        s.setAllowFileAccessFromFileURLs(false);
        s.setAllowUniversalAccessFromFileURLs(false);
        s.setTextZoom(100);
        s.setUseWideViewPort(true);
        s.setLoadWithOverviewMode(true);
        s.setBuiltInZoomControls(false);
        s.setDisplayZoomControls(false);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);

        webView.addJavascriptInterface(new AndroidBridge(), "AndroidBridge");

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                String url = request.getUrl().toString();
                if (url.startsWith("file:///android_asset/")) {
                    return false;
                }
                openExternal(url);
                return true;
            }

            @Override
            @SuppressWarnings("deprecation")
            public boolean shouldOverrideUrlLoading(WebView view, String url) {
                if (url != null && url.startsWith("file:///android_asset/")) {
                    return false;
                }
                openExternal(url);
                return true;
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                super.onPageFinished(view, url);
                view.evaluateJavascript(INJECT_JS, null);
            }
        });

        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (fileCallback != null) {
                    fileCallback.onReceiveValue(null);
                }
                fileCallback = callback;
                try {
                    Intent intent = new Intent(Intent.ACTION_GET_CONTENT);
                    intent.addCategory(Intent.CATEGORY_OPENABLE);
                    intent.setType("*/*");
                    intent.putExtra(Intent.EXTRA_MIME_TYPES, new String[]{"application/json", "text/plain"});
                    startActivityForResult(Intent.createChooser(intent, "选择备份 JSON 文件"), REQ_FILE_CHOOSER);
                    return true;
                } catch (Exception e) {
                    fileCallback = null;
                    toast("无法打开文件选择器");
                    return false;
                }
            }
        });

        webView.setOnLongClickListener(new View.OnLongClickListener() {
            @Override
            public boolean onLongClick(View v) {
                WebView.HitTestResult res = webView.getHitTestResult();
                if (res != null && (res.getType() == WebView.HitTestResult.IMAGE_TYPE
                        || res.getType() == WebView.HitTestResult.SRC_IMAGE_ANCHOR_TYPE)) {
                    String extra = res.getExtra();
                    if (extra != null && extra.startsWith("data:image/png;base64,")) {
                        String ts = new SimpleDateFormat("yyyyMMdd_HHmmss", Locale.US).format(new Date());
                        saveFileInternal("weekly_plan_" + ts + ".png", "image/png", extra, true);
                        return true;
                    }
                }
                return false;
            }
        });

        setContentView(webView);
        webView.loadUrl(ASSET_URL);
    }

    private void openExternal(String url) {
        if (url == null || url.isEmpty()) return;
        try {
            Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
            startActivity(intent);
        } catch (Exception e) {
            toast("无法打开外部链接");
        }
    }

    private void toast(final String msg) {
        runOnUiThread(new Runnable() {
            @Override
            public void run() {
                Toast.makeText(MainActivity.this, msg, Toast.LENGTH_SHORT).show();
            }
        });
    }

    private String sanitizeFileName(String raw, String fallback) {
        String name = raw == null ? "" : raw.trim();
        name = name.replaceAll("[\\\\\\\\/:*?\\\"<>|\\\\r\\\\n]", "_");
        if (name.isEmpty()) name = fallback;
        if (name.length() > 100) name = name.substring(0, 100);
        return name;
    }

    private void saveFileInternal(String fileName, String mimeType, String base64OrDataUrl, boolean shareAfter) {
        try {
            String mime = (mimeType == null || mimeType.trim().isEmpty()) ? "application/octet-stream" : mimeType.trim();
            String safeName = sanitizeFileName(fileName, mime.startsWith("image/") ? "weekly_plan.png" : "grade7_kanban_backup.json");
            String b64 = base64OrDataUrl == null ? "" : base64OrDataUrl.trim();
            int comma = b64.indexOf(',');
            if (b64.startsWith("data:") && comma >= 0) {
                b64 = b64.substring(comma + 1);
            }
            byte[] data = Base64.decode(b64, Base64.DEFAULT);
            if (data == null || data.length == 0) {
                toast("文件内容为空");
                return;
            }

            if (Build.VERSION.SDK_INT >= 29) {
                ContentResolver cr = getContentResolver();
                ContentValues cv = new ContentValues();
                Uri collection;
                String tipDir;
                if (mime.startsWith("image/")) {
                    collection = MediaStore.Images.Media.EXTERNAL_CONTENT_URI;
                    cv.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_PICTURES + "/Grade7Kanban");
                    tipDir = "图库/Grade7Kanban/";
                } else {
                    collection = MediaStore.Downloads.EXTERNAL_CONTENT_URI;
                    cv.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS);
                    tipDir = "下载/";
                }
                cv.put(MediaStore.MediaColumns.DISPLAY_NAME, safeName);
                cv.put(MediaStore.MediaColumns.MIME_TYPE, mime);
                cv.put(MediaStore.MediaColumns.IS_PENDING, 1);

                Uri uri = cr.insert(collection, cv);
                if (uri == null) {
                    toast("保存失败：无法创建文件");
                    return;
                }
                try (OutputStream os = cr.openOutputStream(uri)) {
                    if (os == null) throw new IllegalStateException("null stream");
                    os.write(data);
                    os.flush();
                }
                ContentValues done = new ContentValues();
                done.put(MediaStore.MediaColumns.IS_PENDING, 0);
                cr.update(uri, done, null, null);
                toast("已保存到" + tipDir + safeName);

                if (shareAfter) {
                    Intent share = new Intent(Intent.ACTION_SEND);
                    share.setType(mime);
                    share.putExtra(Intent.EXTRA_STREAM, uri);
                    share.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                    startActivity(Intent.createChooser(share, "分享或打印本周计划表"));
                }
            } else {
                pendingSaveBytes = data;
                pendingSaveMime = mime;
                pendingShareAfterSave = shareAfter;
                Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
                intent.addCategory(Intent.CATEGORY_OPENABLE);
                intent.setType(mime);
                intent.putExtra(Intent.EXTRA_TITLE, safeName);
                startActivityForResult(intent, REQ_SAVE_LEGACY);
            }
        } catch (Exception e) {
            toast("保存失败：" + e.getMessage());
        }
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == REQ_FILE_CHOOSER) {
            if (fileCallback != null) {
                Uri[] results = null;
                if (resultCode == RESULT_OK && data != null) {
                    Uri u = data.getData();
                    if (u != null) results = new Uri[]{u};
                }
                fileCallback.onReceiveValue(results);
                fileCallback = null;
            }
        } else if (requestCode == REQ_SAVE_LEGACY) {
            if (resultCode == RESULT_OK && data != null && data.getData() != null && pendingSaveBytes != null) {
                Uri uri = data.getData();
                try (OutputStream os = getContentResolver().openOutputStream(uri)) {
                    if (os != null) {
                        os.write(pendingSaveBytes);
                        os.flush();
                    }
                    toast("文件已保存");
                    if (pendingShareAfterSave) {
                        Intent share = new Intent(Intent.ACTION_SEND);
                        share.setType(pendingSaveMime);
                        share.putExtra(Intent.EXTRA_STREAM, uri);
                        share.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                        startActivity(Intent.createChooser(share, "分享或打印本周计划表"));
                    }
                } catch (Exception e) {
                    toast("写入文件失败");
                }
            }
            pendingSaveBytes = null;
            pendingSaveMime = null;
            pendingShareAfterSave = false;
        }
    }

    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        if (webView == null) {
            super.onBackPressed();
            return;
        }
        String checkJs = "(function(){"
                + "var mb=document.getElementById('modal-backdrop');"
                + "if(mb&&!mb.classList.contains('hidden')){"
                + "  var cx=document.getElementById('modal-close-x');"
                + "  if(cx){cx.click();return 'handled';}"
                + "  return 'locked';"
                + "}"
                + "var fo=document.getElementById('focus-overlay');"
                + "if(fo&&!fo.classList.contains('hidden')){"
                + "  var ex=document.getElementById('f-exit');"
                + "  if(ex){ex.click();return 'handled';}"
                + "  return 'locked';"
                + "}"
                + "return 'exit';"
                + "})()";
        webView.evaluateJavascript(checkJs, new ValueCallback<String>() {
            @Override
            public void onReceiveValue(String value) {
                if ("\\"handled\\"".equals(value) || "\\"locked\\"".equals(value)) {
                    return;
                }
                long now = System.currentTimeMillis();
                if (now - lastBackPressMs < 2000L) {
                    finish();
                } else {
                    lastBackPressMs = now;
                    toast("再滑一次退出看台");
                }
            }
        });
    }

    @Override
    protected void onDestroy() {
        if (webView != null) {
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }

    private final class AndroidBridge {
        @JavascriptInterface
        public void toggleOrientation() {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    int cur = getResources().getConfiguration().orientation;
                    if (cur == Configuration.ORIENTATION_LANDSCAPE) {
                        setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_SENSOR_PORTRAIT);
                    } else {
                        setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE);
                    }
                }
            });
        }

        @JavascriptInterface
        public void printPage(final String title) {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    if (webView == null) return;
                    try {
                        PrintManager pm = (PrintManager) getSystemService(Context.PRINT_SERVICE);
                        if (pm == null) {
                            toast("当前设备不支持系统打印");
                            return;
                        }
                        String jobName = (title == null || title.trim().isEmpty()) ? "${APP_LABEL}" : title.trim();
                        PrintDocumentAdapter adapter = webView.createPrintDocumentAdapter(jobName);
                        PrintAttributes attrs = new PrintAttributes.Builder()
                                .setMediaSize(PrintAttributes.MediaSize.ISO_A4.asLandscape())
                                .setResolution(new PrintAttributes.Resolution("pdf", "pdf", 300, 300))
                                .setMinMargins(PrintAttributes.Margins.NO_MARGINS)
                                .build();
                        pm.print(jobName, adapter, attrs);
                    } catch (Exception e) {
                        toast("调起打印失败：" + e.getMessage());
                    }
                }
            });
        }

        @JavascriptInterface
        public void saveBase64File(final String fileName, final String mimeType, final String base64Data) {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    saveFileInternal(fileName, mimeType, base64Data, false);
                }
            });
        }

        @JavascriptInterface
        public void setKeepScreenOn(final boolean keep) {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    if (keep) {
                        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                    } else {
                        getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                    }
                }
            });
        }
    }
}
`);
}

function getSigningConfig() {
  const envKs = process.env.APK_KEYSTORE_PATH;
  const envAlias = process.env.APK_KEY_ALIAS;
  const envPass = process.env.APK_KEY_PASS;
  if (envKs && envAlias && envPass) {
    return { ksPath: envKs, alias: envAlias, pass: envPass };
  }

  fs.mkdirSync(SCRATCH, { recursive: true });
  const ksPath = path.join(SCRATCH, 'grade7-kanban.jks');
  const passPath = path.join(SCRATCH, '.apk-signing-pass');
  const alias = envAlias || 'grade7kanban';

  let pass;
  if (fs.existsSync(passPath)) {
    pass = fs.readFileSync(passPath, 'utf8').trim();
  }
  if (!pass) {
    pass = crypto.randomBytes(16).toString('hex');
    fs.writeFileSync(passPath, pass, { mode: 0o600 });
  }
  if (!fs.existsSync(ksPath)) {
    run('keytool', [
      '-genkeypair',
      '-v',
      '-keystore', ksPath,
      '-alias', alias,
      '-keyalg', 'RSA',
      '-keysize', '2048',
      '-validity', '10000',
      '-dname', 'CN=Grade7Kanban, OU=Home, O=Yorkme9, L=Local, S=Local, C=CN',
      '-storepass:env', 'KS_PASS',
      '-keypass:env', 'KS_PASS',
    ], { env: { ...process.env, KS_PASS: pass } });
    fs.chmodSync(ksPath, 0o600);
  }
  return { ksPath, alias, pass };
}

function main() {
  ensureDistHtml();
  const { versionName, versionCode } = parseVersion();
  const outApk = path.join(ROOT, `grade7-study-kanban-v${versionName}.apk`);
  console.log(`[2/7] Preparing Android project (${PKG_NAME} v${versionName} / vc${versionCode})`);
  writeProjectFiles(versionName, versionCode);

  const compiledZip = path.join(WORK_DIR, 'compiled_res.zip');
  console.log('[3/7] Compiling resources with aapt2...');
  run(AAPT2, ['compile', '--dir', path.join(WORK_DIR, 'res'), '-o', compiledZip]);

  const unsignedApk = path.join(WORK_DIR, 'unsigned.apk');
  run(AAPT2, [
    'link',
    '--auto-add-overlay',
    '-I', ANDROID_JAR,
    '--manifest', path.join(WORK_DIR, 'AndroidManifest.xml'),
    '-A', path.join(WORK_DIR, 'assets'),
    '--java', path.join(WORK_DIR, 'gen'),
    '-o', unsignedApk,
    compiledZip,
  ]);

  console.log('[4/7] Compiling Java sources...');
  const javaFiles = [
    path.join(WORK_DIR, 'src', ...PKG_NAME.split('.'), 'MainActivity.java'),
    path.join(WORK_DIR, 'gen', ...PKG_NAME.split('.'), 'R.java'),
  ];
  run('javac', [
    '--release', '8',
    '-encoding', 'UTF-8',
    '-classpath', ANDROID_JAR,
    '-d', path.join(WORK_DIR, 'classes'),
    ...javaFiles,
  ]);

  console.log('[5/7] Converting bytecode to DEX with d8...');
  const classDir = path.join(WORK_DIR, 'classes', ...PKG_NAME.split('.'));
  const classFiles = fs.readdirSync(classDir)
    .filter(f => f.endsWith('.class'))
    .map(f => path.join(classDir, f));
  run(D8, [
    '--min-api', '24',
    '--lib', ANDROID_JAR,
    '--output', path.join(WORK_DIR, 'dex'),
    ...classFiles,
  ]);

  run('zip', ['-q', '-j', unsignedApk, path.join(WORK_DIR, 'dex', 'classes.dex')]);

  console.log('[6/7] Aligning and signing APK (v1+v2+v3)...');
  const alignedApk = path.join(WORK_DIR, 'aligned.apk');
  run(ZIPALIGN, ['-f', '-p', '4', unsignedApk, alignedApk]);

  const { ksPath, alias, pass } = getSigningConfig();
  run(APKSIGNER, [
    'sign',
    '--v1-signing-enabled', 'true',
    '--v2-signing-enabled', 'true',
    '--v3-signing-enabled', 'true',
    '--ks', ksPath,
    '--ks-key-alias', alias,
    '--ks-pass', 'env:KS_PASS',
    '--key-pass', 'env:KS_PASS',
    '--out', outApk,
    alignedApk,
  ], { env: { ...process.env, KS_PASS: pass } });

  console.log('[7/7] Verifying signature...');
  run(APKSIGNER, ['verify', outApk]);
  fs.rmSync(`${outApk}.idsig`, { force: true });
  fs.rmSync(WORK_DIR, { recursive: true, force: true });

  const size = fs.statSync(outApk).size;
  console.log(`Built APK: ${path.basename(outApk)} (${size} bytes, v${versionName}, vc${versionCode})`);
}

main();
