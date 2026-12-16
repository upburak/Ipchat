import { APP_VERSION_LABEL } from '../lib/version.js';
import { useState } from 'react';
import { useStore } from '../state/store.js';
import { api } from '../lib/api.js';
import PinPad from '../components/PinPad.jsx';
import DesignMenu from '../components/DesignMenu.jsx';
import BrandMark from '../components/BrandMark.jsx';
import { LOGIN_HELP, REGISTER_HELP, WAITING_SUBTITLES, WAITING_EXTRA, PIN_HELP } from '../lib/loginHelp.js';

export default function LoginScreen({ onLoggedIn }) {
  const { notice, deviceToken, rememberedUsername, setSession, setAuthPending, setDeviceToken, clearDevice } = useStore();
  const [mode, setMode] = useState(deviceToken ? 'pin' : 'password');
  const [isRegister, setIsRegister] = useState(false);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [pendingUser, setPendingUser] = useState(null); // for post-login pin setup

  async function handlePasswordSubmit(e) {
    e.preventDefault();
    setError('');
    try {
      const result = isRegister ? await api.register(username, password) : await api.login(username, password);
      if (result.status === 'pending') {
        setMode('waiting');
        return;
      }
      setAuthPending(result);
      setPendingUser(result);
      setMode('setpin');
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleSetPin(pin) {
    setError('');
    try {
      const { deviceToken: newToken } = await api.setPin(pin);
      setDeviceToken(newToken, pendingUser.username);
      setSession(pendingUser);
      onLoggedIn();
    } catch (err) {
      setError(err.message);
    }
  }

  async function handlePinLogin(pin) {
    setError('');
    try {
      const result = await api.loginWithPin(deviceToken, pin);
      setSession(result);
      onLoggedIn();
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <div className="screen auth-screen">
      <div className="card auth-card">
        <BrandMark />
        <h1>Ipchat</h1>
        {notice && <p className="error">{notice}</p>}

        {mode === 'pin' && (
          <>
            <p className="subtitle">Merhaba {rememberedUsername}, PIN'ini gir</p>
            <PinPad onSubmit={handlePinLogin} error={error} />
            <p className="help help-center">{PIN_HELP}</p>
            <button
              className="link"
              onClick={() => {
                clearDevice();
                setMode('password');
                setError('');
              }}
            >
              Farklı hesapla giriş yap
            </button>
          </>
        )}

        {mode === 'password' && (
          <>
            <p className="subtitle">{isRegister ? 'Yeni hesap oluştur' : 'Kullanıcı adı ve şifre ile giriş yap'}</p>
            <p className="help">{isRegister ? REGISTER_HELP : LOGIN_HELP}</p>
            <form onSubmit={handlePasswordSubmit}>
              <div className="field">
                <label className="field-label" htmlFor="login-username">Kullanıcı adı</label>
                <input
                  id="login-username"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  autoFocus
                />
              </div>
              <div className="field">
                <label className="field-label" htmlFor="login-password">Şifre</label>
                <input
                  id="login-password"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </div>
              {error && <p className="error">{error}</p>}
              <button type="submit">{isRegister ? 'Kayıt ol' : 'Giriş yap'}</button>
            </form>
            <button className="link" onClick={() => setIsRegister(!isRegister)}>
              {isRegister ? 'Zaten hesabım var' : 'Hesabım yok, kayıt olmak istiyorum'}
            </button>
          </>
        )}

        {mode === 'waiting' && (
          <>
            <p className="subtitle">{WAITING_SUBTITLES[0]}</p>
            <p className="subtitle">{WAITING_SUBTITLES[1]}</p>
            <p className="help help-center">{WAITING_EXTRA}</p>
            <button
              className="link"
              onClick={() => {
                setIsRegister(false);
                setMode('password');
              }}
            >
              Giriş ekranına dön
            </button>
          </>
        )}

        {mode === 'setpin' && (
          <>
            <p className="subtitle">Bu cihaz için 4 haneli hızlı giriş PIN'i belirle</p>
            <PinPad onSubmit={handleSetPin} error={error} />
          </>
        )}
      </div>
      <div className="auth-footer">
        <DesignMenu className="auth-design" />
        {APP_VERSION_LABEL && <div className="version-tag version-tag-login">{APP_VERSION_LABEL}</div>}
      </div>
    </div>
  );
}
