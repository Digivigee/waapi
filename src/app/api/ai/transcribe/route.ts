import { NextResponse } from 'next/server';
import {
  ForbiddenError,
  UnauthorizedError,
  requireRole,
  toErrorResponse,
} from '@/lib/auth/account';
import { decrypt } from '@/lib/whatsapp/encryption';

export async function POST(request: Request) {
  try {
    const { supabase, accountId } = await requireRole('agent');
    const body = (await request.json().catch(() => null)) as { messageId?: string } | null;
    const messageId = body?.messageId?.trim() ?? '';

    if (!messageId) {
      return NextResponse.json({ error: 'messageId is required' }, { status: 400 });
    }

    // Load message and verify account ownership through conversation join
    const { data: msg } = await supabase
      .from('messages')
      .select('id, media_url, media_type, transcript, conversation:conversations!inner(id, account_id)')
      .eq('id', messageId)
      .eq('conversation.account_id', accountId)
      .maybeSingle();

    if (!msg) {
      return NextResponse.json({ error: 'Audio message not found' }, { status: 404 });
    }
    if (msg.transcript) {
      return NextResponse.json({ transcript: msg.transcript, cached: true });
    }
    if (!msg.media_url) {
      return NextResponse.json({ error: 'Message has no audio media URL' }, { status: 400 });
    }

    // Resolve OpenAI key from account's ai_configs (if provider is openai / openai_compatible) or env var
    let openAiKey = process.env.OPENAI_API_KEY?.trim() || '';
    let baseUrl = 'https://api.openai.com/v1';

    const { data: aiCfg } = await supabase
      .from('ai_configs')
      .select('provider, api_key_encrypted, base_url')
      .eq('account_id', accountId)
      .maybeSingle();

    if (aiCfg?.api_key_encrypted) {
      if (aiCfg.provider === 'anthropic' && !openAiKey) {
        return NextResponse.json(
          {
            error:
              'Voice transcription requires an OpenAI Whisper key. Your account uses Anthropic only — switch to OpenAI or set OPENAI_API_KEY.',
          },
          { status: 400 },
        );
      }
      if (aiCfg.provider === 'openai' || aiCfg.provider === 'openai_compatible') {
        try {
          openAiKey = decrypt(aiCfg.api_key_encrypted as string);
          if (typeof aiCfg.base_url === 'string' && aiCfg.base_url.trim()) {
            baseUrl = aiCfg.base_url.trim().replace(/\/+$/, '');
          }
        } catch {
          // fall back to env var if present
        }
      }
    }

    if (!openAiKey) {
      return NextResponse.json(
        {
          error:
            'OpenAI Whisper API key is not configured. Add an OpenAI key in Settings → AI Assistant or set OPENAI_API_KEY.',
        },
        { status: 400 },
      );
    }

    await supabase
      .from('messages')
      .update({ transcript_status: 'pending' })
      .eq('id', msg.id);

    // Fetch audio bytes (supports relative proxy paths via request origin)
    const mediaUrl = String(msg.media_url);
    const resolvedUrl = mediaUrl.startsWith('/')
      ? `${new URL(request.url).origin}${mediaUrl}`
      : mediaUrl;

    const cookieHeader = request.headers.get('cookie') ?? '';
    const audioRes = await fetch(resolvedUrl, {
      headers: mediaUrl.startsWith('/') && cookieHeader ? { cookie: cookieHeader } : undefined,
    });
    if (!audioRes.ok) {
      await supabase
        .from('messages')
        .update({ transcript_status: 'failed' })
        .eq('id', msg.id);
      return NextResponse.json({ error: 'Failed to download audio media' }, { status: 502 });
    }

    const bytes = await audioRes.arrayBuffer();
    const contentType = String(msg.media_type || audioRes.headers.get('content-type') || 'audio/ogg');
    const ext = contentType.includes('mpeg') || contentType.includes('mp3')
      ? 'mp3'
      : contentType.includes('wav')
        ? 'wav'
        : contentType.includes('mp4') || contentType.includes('m4a')
          ? 'm4a'
          : 'ogg';

    const form = new FormData();
    form.append('model', 'whisper-1');
    form.append('file', new Blob([bytes], { type: contentType }), `voice.${ext}`);

    const whisperRes = await fetch(`${baseUrl}/audio/transcriptions`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${openAiKey}` },
      body: form,
    });
    const whisperJson = (await whisperRes.json().catch(() => ({}))) as {
      text?: string;
      error?: { message?: string };
    };

    if (!whisperRes.ok || typeof whisperJson.text !== 'string') {
      await supabase
        .from('messages')
        .update({ transcript_status: 'failed' })
        .eq('id', msg.id);
      return NextResponse.json(
        { error: whisperJson.error?.message || `Whisper API error (${whisperRes.status})` },
        { status: 502 },
      );
    }

    const nowIso = new Date().toISOString();
    await supabase
      .from('messages')
      .update({
        transcript: whisperJson.text.trim(),
        transcript_status: 'completed',
        transcribed_at: nowIso,
      })
      .eq('id', msg.id);

    return NextResponse.json({
      transcript: whisperJson.text.trim(),
      transcribedAt: nowIso,
    });
  } catch (error) {
    if (error instanceof UnauthorizedError || error instanceof ForbiddenError) {
      return toErrorResponse(error);
    }
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Transcription failed' },
      { status: 500 },
    );
  }
}
