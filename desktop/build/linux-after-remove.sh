#!/bin/bash
# Ipchat .deb kaldırma sonrası betiği (postrm). electron-builder'ın varsayılan after-remove.tpl
# içeriği (26.x) aşağıda aynen durur. Kullanıcı verisi (~/.config/ipchat-desktop) silinmez.
# Not: ${...} biçimi electron-builder makrosudur; kendi kodumuzda kullanılmaz.

# --- ipchat ufw başla ---
# Yalnızca gerçek kaldırmada (güncellemede değil) ve ufw kurulu VE etkinse kurallar silinir.
if { [ "$1" = "remove" ] || [ "$1" = "purge" ]; } && command -v ufw >/dev/null 2>&1; then
  if LC_ALL=C ufw status 2>/dev/null | grep -q '^Status: active'; then
    ufw delete allow 3000/tcp >/dev/null 2>&1 || true
    ufw delete allow 41234/udp >/dev/null 2>&1 || true
  fi
fi
# --- ipchat ufw bitti ---


# Delete the link to the binary
# update-alternatives --remove <name> <path>: 'path' must be the registered alternative binary,
# not the generic symlink — see https://man7.org/linux/man-pages/man1/update-alternatives.1.html
if type update-alternatives >/dev/null 2>&1; then
    update-alternatives --remove '${executable}' '/opt/${sanitizedProductName}/${executable}'
else
    rm -f '/usr/bin/${executable}'
fi

APPARMOR_PROFILE_DEST='/etc/apparmor.d/${executable}'

# Remove and unload apparmor profile.
if [ -f "$APPARMOR_PROFILE_DEST" ]; then
  # Unload the profile from the running kernel before deleting the file so the
  # policy is not left enforced until the next reboot.  Mirror the chroot guard
  # used in the after-install script — live AppArmor operations are not
  # meaningful inside a chroot.
  # https://wiki.debian.org/AppArmor/HowToUse
  if apparmor_status --enabled > /dev/null 2>&1; then
    if ! { [ -x '/usr/bin/ischroot' ] && /usr/bin/ischroot; } && hash apparmor_parser 2>/dev/null; then
      apparmor_parser --remove "$APPARMOR_PROFILE_DEST" || true
    fi
  fi
  rm -f "$APPARMOR_PROFILE_DEST"
fi
exit 0
