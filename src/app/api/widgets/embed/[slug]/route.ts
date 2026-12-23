import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/automations/admin-client';

function jsStr(value: string): string {
  return JSON.stringify(String(value ?? ''));
}

export async function GET(
  request: Request,
  context: { params: Promise<{ slug: string }> },
) {
  const { slug } = await context.params;
  if (!slug || slug.length > 100) {
    return new NextResponse('// Invalid widget slug', {
      status: 404,
      headers: { 'Content-Type': 'application/javascript; charset=utf-8' },
    });
  }

  const admin = supabaseAdmin();
  const { data: widget } = await admin
    .from('whatsapp_widgets')
    .select('slug, greeting_text, button_text, primary_color, position, is_active')
    .eq('slug', slug)
    .eq('is_active', true)
    .maybeSingle();

  if (!widget) {
    return new NextResponse('// Widget not found or inactive', {
      status: 404,
      headers: { 'Content-Type': 'application/javascript; charset=utf-8' },
    });
  }

  const origin = new URL(request.url).origin;
  const href = `${origin}/w/${encodeURIComponent(widget.slug as string)}`;
  const color = /^#[0-9a-fA-F]{3,8}$/.test(String(widget.primary_color || ''))
    ? String(widget.primary_color)
    : '#25D366';
  const side = widget.position === 'bottom-left' ? 'left' : 'right';
  const greeting = String(widget.greeting_text || 'Chat with us on WhatsApp');
  const buttonText = String(widget.button_text || 'Chat on WhatsApp');

  const script = `(function(){
  if (window.__raasWaWidgetLoaded_${JSON.stringify(slug).replace(/[^a-zA-Z0-9_]/g, '_')}) return;
  window.__raasWaWidgetLoaded_${JSON.stringify(slug).replace(/[^a-zA-Z0-9_]/g, '_')} = true;
  var init = function() {
    var wrap = document.createElement('div');
    wrap.style.cssText = 'position:fixed;bottom:20px;${side}:20px;z-index:999999;font-family:system-ui,-apple-system,sans-serif;display:flex;flex-direction:column;align-items:${side === 'left' ? 'flex-start' : 'flex-end'};gap:8px;';
    var tip = document.createElement('div');
    tip.textContent = ${jsStr(greeting)};
    tip.style.cssText = 'background:#ffffff;color:#111827;padding:8px 12px;border-radius:10px;font-size:13px;box-shadow:0 4px 16px rgba(0,0,0,0.12);max-width:220px;';
    var btn = document.createElement('a');
    btn.href = ${jsStr(href)};
    btn.target = '_blank';
    btn.rel = 'noopener noreferrer';
    btn.setAttribute('aria-label', ${jsStr(buttonText)});
    btn.style.cssText = 'display:inline-flex;align-items:center;gap:8px;background:${color};color:#ffffff;text-decoration:none;font-weight:600;font-size:14px;padding:12px 18px;border-radius:9999px;box-shadow:0 6px 20px rgba(0,0,0,0.18);transition:transform 0.15s ease;';
    btn.innerHTML = '<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm5.5 14.1c-.2.6-1.3 1.2-1.8 1.2-.5.1-1 .1-1.6-.1a14 14 0 0 1-1.5-.6c-2.6-1.1-4.3-3.7-4.4-3.9-.1-.2-1-1.4-1-2.6 0-1.2.6-1.8.9-2.1.2-.2.5-.3.7-.3h.5c.2 0 .4 0 .6.5l.8 2c.1.2.1.3 0 .5l-.3.5-.4.4c-.1.1-.3.3-.1.6.1.2.6 1 1.4 1.7.9.8 1.7 1.1 2 1.2.2.1.4.1.5-.1l.7-.8c.2-.2.3-.2.6-.1l1.9.9c.2.1.4.2.5.3.1.1.1.6-.1 1.2z"/></svg><span></span>';
    btn.querySelector('span').textContent = ${jsStr(buttonText)};
    btn.onmouseenter = function(){ btn.style.transform = 'scale(1.04)'; };
    btn.onmouseleave = function(){ btn.style.transform = 'scale(1)'; };
    wrap.appendChild(tip);
    wrap.appendChild(btn);
    document.body.appendChild(wrap);
  };
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();`;

  return new NextResponse(script, {
    status: 200,
    headers: {
      'Content-Type': 'application/javascript; charset=utf-8',
      'Cache-Control': 'public, max-age=60, s-maxage=300',
    },
  });
}
