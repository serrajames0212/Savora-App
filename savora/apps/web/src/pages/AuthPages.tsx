import React, { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import api, { problem } from '../lib/api';
import { useUserStore } from '../stores/useUserStore';
import { Brand } from '../ui/Brand';
import { Button, C, Card, F, Field, inputStyle, Notice, P, Page, Stack, LinkButton } from '../ui/kit';

export const WelcomePage: React.FC = () => {
  const { isAuthenticated, onboardingComplete } = useUserStore();
  if (isAuthenticated) return <Navigate to={onboardingComplete ? '/home' : '/onboarding'} replace />;
  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
      <Brand tagline="Taste, remembered differently." sub="A private beta. Tell Paliato what you love, and it will choose where to eat and what to cook with you." />
      <Page>
        <Stack gap={10}>
          <LinkButton to="/register" full>Create your Taste Genome</LinkButton>
          <LinkButton to="/login" full variant="secondary">I already have an account</LinkButton>
          <P muted small style={{ textAlign: 'center', marginTop: 8 }}>About three minutes. You can skip anything you have not tried.</P>
        </Stack>
      </Page>
    </div>
  );
};

const AuthForm: React.FC<{ mode: 'login' | 'register' }> = ({ mode }) => {
  const nav = useNavigate();
  const setUser = useUserStore((s) => s.setUser);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await api.post(mode === 'login' ? '/auth/login' : '/auth/register', mode === 'login' ? { email, password } : { name, email, password });
      setUser(res.data.user, res.data.token);
      nav(res.data.user.onboardingComplete ? '/home' : '/onboarding', { replace: true });
    } catch (err) {
      const p = problem(err);
      setError(p.status === 401 ? 'That email and password do not match.' : p.status === 409 ? 'That email already has an account. Sign in instead.' : p.status === 400 ? (mode === 'register' ? 'Use a valid email and a password of at least 8 characters.' : 'Enter your email and password.') : p.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
      <div style={{ width: '100%', maxWidth: 420 }}>
        <div style={{ textAlign: 'center', fontFamily: F.display, fontSize: 30, letterSpacing: '0.22em', color: C.bronze, marginBottom: 20 }}>paliato</div>
        <Card>
          <h1 style={{ fontFamily: F.display, fontWeight: 400, fontSize: 28, color: C.ivory, margin: '0 0 16px' }}>{mode === 'login' ? 'Welcome back.' : 'Create your account.'}</h1>
          <form onSubmit={submit} noValidate>
            <Stack gap={14}>
              {mode === 'register' && (
                <Field label="First name" htmlFor="name">
                  <input id="name" autoComplete="given-name" value={name} onChange={(e) => setName(e.target.value)} required style={inputStyle} />
                </Field>
              )}
              <Field label="Email" htmlFor="email">
                <input id="email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required style={inputStyle} />
              </Field>
              <Field label="Password" htmlFor="password" hint={mode === 'register' ? 'At least 8 characters.' : undefined}>
                <input id="password" type="password" autoComplete={mode === 'login' ? 'current-password' : 'new-password'} value={password} onChange={(e) => setPassword(e.target.value)} required style={inputStyle} />
              </Field>
              {error && <Notice tone="error">{error}</Notice>}
              <Button type="submit" full loading={busy}>{mode === 'login' ? 'Sign in' : 'Continue'}</Button>
            </Stack>
          </form>
        </Card>
        <P muted small style={{ textAlign: 'center', marginTop: 16 }}>
          {mode === 'login' ? <>New here? <Link to="/register" style={{ color: C.bronze }}>Create an account</Link></> : <>Already have an account? <Link to="/login" style={{ color: C.bronze }}>Sign in</Link></>}
        </P>
      </div>
    </div>
  );
};

export const LoginPage: React.FC = () => <AuthForm mode="login" />;
export const RegisterPage: React.FC = () => <AuthForm mode="register" />;
