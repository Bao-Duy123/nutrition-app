import type { Session } from '@supabase/supabase-js';
import { formatSupabaseError, logSupabaseError, supabase } from '../services/supabase';

export type OAuthCallbackResult =
  | { session: Session; errorTitle?: never; errorMessage?: never }
  | { session: null; errorTitle: string; errorMessage: string };

/**
 * Parses an OAuth callback URL (PKCE code or implicit tokens) and establishes a Supabase session.
 */
export async function exchangeOAuthCallbackUrl(url: string): Promise<OAuthCallbackResult> {
  const callbackUrl = new URL(url);
  const hashParams = new URLSearchParams(callbackUrl.hash.replace(/^#/, ''));
  const callbackError =
    callbackUrl.searchParams.get('error_description') ??
    callbackUrl.searchParams.get('error') ??
    hashParams.get('error_description') ??
    hashParams.get('error');

  if (callbackError) {
    return {
      session: null,
      errorTitle: 'Đăng nhập Google thất bại',
      errorMessage: logSupabaseError('auth.googleOAuth.callback', { message: callbackError }),
    };
  }

  const code = callbackUrl.searchParams.get('code');
  const accessToken = hashParams.get('access_token');
  const refreshToken = hashParams.get('refresh_token');

  if (code) {
    const { data: sessionData, error: exchangeError } =
      await supabase.auth.exchangeCodeForSession(code);
    if (exchangeError) {
      return {
        session: null,
        errorTitle: 'Không thể tạo phiên đăng nhập',
        errorMessage: logSupabaseError('auth.googleOAuth.exchangeCodeForSession', exchangeError),
      };
    }
    if (!sessionData.session) {
      return {
        session: null,
        errorTitle: 'Đăng nhập Google chưa hoàn tất',
        errorMessage: 'Supabase không trả về phiên đăng nhập.',
      };
    }
    return { session: sessionData.session };
  }

  if (accessToken && refreshToken) {
    const { data: sessionData, error: sessionError } = await supabase.auth.setSession({
      access_token: accessToken,
      refresh_token: refreshToken,
    });
    if (sessionError) {
      return {
        session: null,
        errorTitle: 'Không thể tạo phiên đăng nhập',
        errorMessage: logSupabaseError('auth.googleOAuth.setSession', sessionError),
      };
    }
    if (!sessionData.session) {
      return {
        session: null,
        errorTitle: 'Đăng nhập Google chưa hoàn tất',
        errorMessage: 'Supabase không trả về phiên đăng nhập.',
      };
    }
    return { session: sessionData.session };
  }

  const oauthError = { message: 'OAuth callback did not contain an authorization code or tokens.' };
  console.error('[Supabase][auth.googleOAuth.callback]', oauthError);
  return {
    session: null,
    errorTitle: 'Đăng nhập Google chưa hoàn tất',
    errorMessage: `${formatSupabaseError(oauthError)}\n\nKiểm tra Redirect URLs trong Supabase Auth.`,
  };
}
