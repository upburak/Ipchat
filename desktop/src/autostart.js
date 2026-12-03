export const AUTOSTART_NAME = 'Ipchat';

export const loginItemSettings = (openAtLogin) => ({ openAtLogin, name: AUTOSTART_NAME });

export const loginItemQuery = () => ({ name: AUTOSTART_NAME });

// 0.6.7'den beri uygulama kendiliğinden oturum açılışına kaydolmaz. Eski sürümlerin bıraktığı kayıt
// ilk açılışta bir kez silinir; kullanıcı sonra tepsiden bilinçli açarsa bir daha dokunulmaz.
export const autostartStartupAction = (config, isPackaged) =>
  isPackaged && !config.autostartDefaultOff ? 'clear' : 'none';
