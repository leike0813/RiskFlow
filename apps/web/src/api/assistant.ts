import { AssistantStreamEventSchema } from "@riskflow/contracts";
import type { AssistantActivity, AssistantRequest, AssistantResult } from "@riskflow/contracts";
import { postRaw, unwrapQueryResult } from "./client";
export const assistantPath = (projectId: string) =>
  "/api/v1/projects/" + encodeURIComponent(projectId) + "/assistant";
export async function assistantRequest(
  projectId: string,
  body: AssistantRequest,
  signal?: AbortSignal,
  onText?: (text: string) => void,
  onActivity?: (activity: AssistantActivity) => void,
) {
  return unwrapQueryResult(
    await postRaw({
      ...(body.kind === "send" && onText
        ? {
            stream: async (response: Response) => {
              const reader = response.body?.pipeThrough(new TextDecoderStream()).getReader();
              if (!reader) throw Error("EMPTY_STREAM");
              let pending = "";
              try {
                for (;;) {
                  const { value, done } = await reader.read();
                  if (done) throw Error("INCOMPLETE_STREAM");
                  const lines = (pending + value).split("\n");
                  pending = lines.pop()!;
                  for (const line of lines) {
                    const event = AssistantStreamEventSchema.parse(JSON.parse(line));
                    if (event.turnId !== body.turnId || event.kind === "error")
                      throw Error("STREAM_FAILURE");
                    if (event.kind === "final") return { kind: "succeeded", result: event.result };
                    if (event.kind === "activity") onActivity?.(event.activity);
                    else onText(event.text);
                  }
                }
              } finally {
                reader.releaseLock();
              }
            },
          }
        : {}),
      path: assistantPath(projectId),
      body,
      ...(signal ? { signal } : {}),
    }),
  ) as AssistantResult;
}
