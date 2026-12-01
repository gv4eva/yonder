# Schedules and triggers

## Schedules

A schedule starts an agent at set times, such as "every day at 9:00,
check the new issues in shop". Open **Settings › Automations**, or tell
an agent to make one.

A schedule has a name, a workspace, a task and a timing. It can also have
its own profile, model and effort. You can pause it, and read its past
runs.

- **Repeat** sets the timing: **Every N hours**, **Daily** or
  **Weekdays** at a time, or **Cron**. A cron line has 5 fields in the
  local time of the computer, such as `0 9 * * 1` for Mondays at 9:00.
- **Retries** sets how many times a run that fails or is not done
  continues: from 0 to 5, and 2 when you do not set it.

## Triggers

A trigger starts an agent when something happens, such as a new error in
your error tracker. Open **Settings › Automations**.

A trigger starts in one of two ways:

- **A script.** Yonder runs it each minute in the folder of the workspace.
  Each new line that it prints is one event. A run has 60 seconds at
  most. The first run only notes its lines, so they start no agent.
- **A webhook.** A service sends a request to the address of the trigger.
  When the computer is online, the **URL** row gives the address, such as
  `https://mcp.yonder.so/<id>/hook/<secret>`. The request must be a POST.
  With a **Signing secret**, the trigger takes only the requests that
  Sentry, Linear, GitHub or Stripe signed.

Tap **Set up with Claude Code**, and an agent writes the script with you.

The agents of schedules and triggers run on your own computer, with its
CLIs and its logins.

A `yonder://new?...` link of a source in `trustedLinkSources` of
`config.json` also starts an agent, after your yes on a card.
