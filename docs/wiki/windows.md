# Windows

Yonder on Windows 10 and 11. The build is as on Linux (`omarchy.md`): the same bridge, compiled for Windows, and the
page of the bridge in Edge as the window. The code: `windows/install.ps1`, `windows/yonder.ps1`, `windows/yonder.cmd`,
`windows/release.ts`, and `WINDOWS` in `bridge/main.ts`. The install steps are in `docs/setup/windows.md`.

## Decisions

- **The window is not a Tauri app.** The Mac app (`src-tauri/src/main.rs`) uses the CGEvent tap, `caffeinate`,
  `osascript` and the Swift helpers, which do not build on Windows. A Tauri build for Windows needs `cargo-xwin`, LLVM
  and NSIS on a Mac, and a Windows computer for each test. The bridge compiles for Windows with Bun alone.
- **The call key is Ctrl + Alt + Y, not Win + Y.** Windows keeps the Windows key combinations for itself. The key
  belongs to the `Yonder Call` shortcut of the Start menu, because Windows gives such a shortcut a key with no code.
- **The update starts its installer with `Start-Process`, in a hidden console of its own.** A child of the bridge
  ends with the bridge (the job object of Bun), and a detached PowerShell with no console runs nothing.
- **The bridge installs only an archive that the release key signed**, as on Linux. See `omarchy.md`.
- **The releases for Windows and Linux compile with no minify.** Bun prints the source line of an error, and a
  minified line put some KB into `bridge.log` for each error.
- **`yonder-bridge.exe` has no signature.** An install through `irm | iex` gets no mark of the web, so SmartScreen
  shows no warning. Azure Artifact Signing costs about US$10 a month, and only some countries can use it.
- **The window has its own sign-in**, in its Edge profile. A call needs an account, so `yonder call` in a window with
  no sign-in shows the sign-up page.
- **A path check uses `sep` and `isAbsolute`, never a `/` in the code.** `normalize("/")` gives `\` on Windows, and a
  path can start with a drive, such as `C:\`.

## Limits

- **Smart App Control blocks Yonder.** It blocks a program with no signature and no reputation. Defender can also
  flag a new program.
- **The QR code of `yonder pair` has 31 lines.** A new PowerShell window has 30 lines. A code that fits needs a
  shorter link, so a change in the phone apps.
- **No dictation in the window.** The bridge tells the user to press Windows + H, the voice typing of Windows.
- **No scan of Yonder Preview.** Windows has no `lsof`, so only an address that the user adds shows.
- **An agent in another CLI stops with a signal to the process.** Windows has no process groups.
- **Windows cannot replace a program that runs.** So the installer stops the loop of `yonder serve` and the bridge
  first. The agents keep running.
- **No Arm build and no tray icon.** Windows on Arm runs the x64 build through its emulation.
- **The first call stops at the microphone prompt of Edge.** `yonder call` cannot end a call that connects. The window
  keeps the permission, so the next call shows no prompt.

## Not tested

- **A real press of Ctrl + Alt + Y.** A press that an agent makes (`keybd_event`, `SendKeys`) reaches no hotkey of
  Windows. A start of `Yonder Call.lnk` with `Start-Process` starts a call.
- **A PC with Smart App Control on.** An agent did the one test on a real PC, with it off, through `other_computer`.
