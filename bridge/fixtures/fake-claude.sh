#!/bin/sh
# A fake claude: each profile folder is signed out until `auth login` reads a code.
echo "$*" >> "$FAKE_LOG"
dir="${CLAUDE_CONFIG_DIR:-}"
case "$1 $2" in
  "auth status")
    if [ -z "$dir" ] || [ -f "$dir/signed-in" ]; then echo '{"loggedIn": true, "email": "a@b.c", "subscriptionType": "max"}'; else echo '{"loggedIn": false}'; fi
    exit 0;;
  "auth login")
    printf 'If the browser didn'"'"'t open, visit:\nhttps://claude.com/cai/oauth/authorize?code=true&state=x\nPaste code here: '
    read code
    mkdir -p "$dir"; touch "$dir/signed-in"; echo "Login successful."; exit 0;;
  "--version "*) echo "2.5.0 (Claude Code)"; exit 0;;
esac
exit 0
