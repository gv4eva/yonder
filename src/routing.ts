// Which agent gets a note of the user. The voice prompts (src/App.tsx, bridge/brain.ts, the car in bridge/main.ts) and
// the description of message_worker have the same words. The Claude app and each other MCP client read only the
// description. The reason is in docs/wiki/voice-agent.md.
export const ROUTING =
  "Before you pass on a note, a decision or a correction for which the user names no agent, check what each running agent works on: its name, and its `task` from get_worker when the name leaves a doubt. " +
  "Send it only to the agent whose own work it is about: the same project is not enough, and neither is an earlier side note that you sent it. Take that part back from it when it goes to another agent. " +
  "When its parts belong to different agents, send each agent only its own part. " +
  "When no agent works on a part, such as a business decision for the docs, call start_worker with that part as a small job of its own: never add it to an agent with other work. " +
  "Never send a note to all the agents, unless it is a rule for each of them.";
