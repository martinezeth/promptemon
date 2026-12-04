import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { GoogleGenAI, ThinkingLevel } from "@google/genai";
import OpenAI from "openai";
import { zodTextFormat } from "openai/helpers/zod";
import { z } from "zod";
import { DESIGN_TIMEOUT_MS, MODELS, TURN_TIMEOUT_MS, type AdapterId } from "../../config/models.ts";
import { CreatureSpecSchema, MoveReplySchema, type ModelAdapter } from "../../shared/types.ts";

type RealId = Exclude<AdapterId, "dummy">;
type Phase = "design" | "turn";

interface Request {
  phase: Phase;
  prompt: string;
  schema: typeof CreatureSpecSchema | typeof MoveReplySchema;
  timeout: number;
  signal: AbortSignal;
}

function key(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing ${name}`);
  return value;
}

function provider(id: RealId): (request: Request) => Promise<string> {
  if (id === "claude") {
    const client = new Anthropic({ apiKey: key("ANTHROPIC_API_KEY"), maxRetries: 0 });
    return async ({ phase, prompt, schema, timeout, signal }) => {
      const reply = await client.messages.create({
        model: MODELS.claude.id,
        max_tokens: 8192,
        messages: [{ role: "user", content: prompt }],
        output_config: { effort: MODELS.claude[phase], format: zodOutputFormat(schema) },
      }, { timeout, signal });
      if (reply.stop_reason !== "end_turn") throw new Error(`Claude stopped: ${reply.stop_reason}`);
      return reply.content.filter(block => block.type === "text").map(block => block.text).join("");
    };
  }
  if (id === "gpt") {
    const client = new OpenAI({ apiKey: key("OPENAI_API_KEY"), maxRetries: 0 });
    return async ({ phase, prompt, schema, timeout, signal }) => {
      const reply = await client.responses.create({
        model: MODELS.gpt.id,
        input: prompt,
        reasoning: { effort: MODELS.gpt[phase] },
        text: { format: zodTextFormat(schema, phase) },
      }, { timeout, signal });
      if (reply.status !== "completed" || reply.output.some(item =>
        item.type === "message" && item.content.some(part => part.type === "refusal")
      )) throw new Error("GPT did not complete the structured reply");
      return reply.output_text;
    };
  }

  const client = new GoogleGenAI({ apiKey: key("GOOGLE_API_KEY"), vertexai: false });
  return async ({ phase, prompt, schema, timeout, signal }) => {
    const level = MODELS.gemini[phase];
    const reply = await client.models.generateContent({
      model: MODELS.gemini.id,
      contents: prompt,
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel[level.toUpperCase() as Uppercase<typeof level>] },
        responseMimeType: "application/json",
        responseJsonSchema: z.toJSONSchema(schema, { target: "openapi-3.0" }),
        httpOptions: { timeout, retryOptions: { attempts: 1 } },
        abortSignal: signal,
      },
    });
    if (reply.candidates?.[0]?.finishReason !== "STOP") throw new Error("Gemini did not complete the structured reply");
    return reply.text ?? "";
  };
}

export function createRealAdapter(id: RealId): ModelAdapter {
  const generate = provider(id);
  async function request(phase: Phase, prompt: string): Promise<unknown> {
    const design = phase === "design";
    const timeout = design ? DESIGN_TIMEOUT_MS : TURN_TIMEOUT_MS;
    const schema = design ? CreatureSpecSchema : MoveReplySchema;
    const signal = AbortSignal.timeout(timeout);
    try {
      const text = await generate({ phase, prompt, schema, timeout, signal });
      signal.throwIfAborted();
      return JSON.parse(text);
    } catch (error) {
      if (signal.aborted || error instanceof Anthropic.APIConnectionTimeoutError ||
          error instanceof OpenAI.APIConnectionTimeoutError ||
          (error instanceof Error && "status" in error && [408, 504].some(status => status === error.status))) {
        throw new DOMException(`${id} ${phase} request timed out`, "TimeoutError");
      }
      throw error;
    }
  }

  return {
    id,
    async designCreature({ brief, rulebook }, rejection) {
      const result = await request("design", JSON.stringify({ brief, rulebook, rejection }));
      return CreatureSpecSchema.parse(result);
    },
    async chooseMove(view) {
      const prompt = `Choose one of the legal moves and explain your choice in one sentence.\n${JSON.stringify(view)}`;
      const result = await request("turn", prompt);
      if (result && typeof result === "object" && "reason" in result && typeof result.reason === "string") {
        result.reason = result.reason.trim().slice(0, 200);
      }
      return MoveReplySchema.parse(result);
    },
  };
}
