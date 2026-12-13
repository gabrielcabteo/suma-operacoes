import { supabase } from './storage';
function client() {
  if (!supabase) throw Error('O acesso à conta está indisponível.');
  return supabase;
}
export class AccountError extends Error {
  constructor(
    message: string,
    public code?: string,
  ) {
    super(message);
  }
}
function fail(error: { message: string; code?: string }) {
  const messages: Record<string, string> = {
    weak_password: 'Escolha uma senha mais forte, com pelo menos 8 caracteres.',
    same_password: 'Escolha uma senha diferente da anterior.',
    reauthentication_needed: 'Confirme sua identidade com o código enviado ao seu e-mail.',
    reauthentication_not_valid: 'O código de confirmação não é válido. Solicite outro código.',
    over_email_send_rate_limit: 'Aguarde alguns minutos antes de solicitar outro e-mail.',
    over_request_rate_limit: 'Muitas tentativas. Aguarde alguns minutos.',
    email_address_not_authorized:
      'Não foi possível enviar o e-mail de confirmação. Use sua conta Google ou fale com o responsável.',
    signup_disabled: 'O cadastro por e-mail está indisponível. Use sua conta Google.',
    user_banned: 'Esta conta está bloqueada.',
    email_not_confirmed: 'Confirme seu e-mail antes de entrar.',
    session_not_found: 'Sua sessão expirou. Entre novamente.',
    validation_failed: 'Confira o e-mail e os campos preenchidos.',
    reauthentication_required: 'Entre novamente para confirmar essa alteração.',
  };
  throw new AccountError(
    messages[error.code || ''] || 'Não foi possível concluir. Confira os dados e tente novamente.',
    error.code,
  );
}
const returnUrl = () => new URL(import.meta.env.BASE_URL, window.location.origin).href;
export async function createAccount(name: string, email: string, password: string) {
  if (!name.trim()) throw new AccountError('Informe seu nome.');
  if (password.length < 8) throw new AccountError('Use pelo menos 8 caracteres na senha.');
  const { data, error } = await client().auth.signUp({
    email: email.trim(),
    password,
    options: { emailRedirectTo: returnUrl(), data: { full_name: name.trim().slice(0, 160) } },
  });
  if (error) fail(error);
  return { needsConfirmation: !data.session };
}
export async function requestPasswordReset(email: string) {
  const { error } = await client().auth.resetPasswordForEmail(email.trim(), {
    redirectTo: returnUrl(),
  });
  if (error) fail(error);
}
export async function loadAccount() {
  const { data, error } = await client().auth.getUser();
  if (error) fail(error);
  if (!data.user) throw new AccountError('Entre novamente para configurar sua conta.');
  const user = data.user;
  return {
    email: user.email || '',
    name: String(user.user_metadata?.full_name || user.user_metadata?.name || ''),
  };
}
export async function saveAccountName(name: string) {
  if (!name.trim()) throw new AccountError('Informe seu nome.');
  const { error } = await client().auth.updateUser({
    data: { full_name: name.trim().slice(0, 160) },
  });
  if (error) fail(error);
}
export async function saveAccountPassword(password: string, currentPassword = '', nonce = '') {
  if (password.length < 8) throw new AccountError('Use pelo menos 8 caracteres na nova senha.');
  const { error } = await client().auth.updateUser({
    password,
    ...(currentPassword ? { current_password: currentPassword } : {}),
    ...(nonce ? { nonce: nonce.trim() } : {}),
  });
  if (error) fail(error);
}
export async function requestReauthentication() {
  const { error } = await client().auth.reauthenticate();
  if (error) fail(error);
}
