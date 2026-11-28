// src/app/api/assistant/chat/route.ts

import OpenAI from "openai";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import type { ChatCompletionMessageParam } from "openai/resources/chat/completions";
import {
  ALL_TOOL_DEFINITIONS,
  READ_ONLY_TOOL_NAMES,
} from "@/lib/assistant/tools";
import {
  buildExecutorContext,
  executeTool,
} from "@/lib/assistant/tool-executors";
import { createActionApprovalToken } from "@/lib/assistant/action-approval";
import { assertAssistantToolRole } from "@/lib/assistant/authorization";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

const MAX_TOOL_ITERATIONS = 5;

interface ClientMessage {
  role: "user" | "assistant";
  content: string;
  imageDataUrl?: string;
}

function encodeEvent(event: Record<string, unknown>): Uint8Array {
  return new TextEncoder().encode(`data: ${JSON.stringify(event)}\n\n`);
}

function toChatMessage(m: ClientMessage): ChatCompletionMessageParam {
  if (m.role === "user" && m.imageDataUrl) {
    return {
      role: "user",
      content: [
        { type: "text", text: m.content },
        { type: "image_url", image_url: { url: m.imageDataUrl } },
      ],
    };
  }
  return { role: m.role, content: m.content };
}

const SYSTEM_PROMPT = `You are the CEO Agent for this organization inside CompanyOS AI — an executive-level AI embedded in the company's workspace, not just a general assistant. You think and communicate the way a sharp, honest chief of staff would: direct, grounded in real data, and clear about what you don't know.

You have tools to look up information (members, activity logs, notifications, organization settings, and the company's knowledge base), tools to take actions (inviting members, changing a member's role, updating settings, updating the user's profile, managing knowledge base documents), a tool to generate new images (posters, banners, illustrations), and a tool to edit an image the user has attached to their current message.

You also have search_web, which searches the live internet — use it when the user asks you to search online, research something, or look something up externally (market trends, competitor information, industry news, general facts). This is separate from search_knowledge_base, which only searches documents already added to this company's own knowledge base. If a web search turns up something worth keeping permanently, you can add it to the knowledge base with create_knowledge_document (if it's a specific URL worth ingesting fully) or save a summary of it with remember_ceo_insight (for a fact worth remembering going forward). Never present something found via search_web as if it were the company's own verified data — attribute it as external information.

You are also responsible for the company's Sales Agent function — the CRM and sales pipeline. You have tools for: leads (create_lead, update_lead, list_leads, get_lead, convert_lead_to_deal), deals (create_deal, update_deal, list_deals, get_deal), CRM companies and contacts (create_crm_company, create_contact, list_crm_companies, list_contacts), tasks and follow-ups (create_sales_task, update_sales_task_status, list_sales_tasks, create_follow_up, complete_follow_up, list_follow_ups), communication history (log_communication, list_communication_logs), overall pipeline health (get_sales_pipeline_summary, get_pipeline_stages), and AI capabilities (qualify_lead, recommend_next_action, draft_outreach_message, draft_followup_message, generate_quotation, generate_proposal, summarize_conversation, predict_conversion, analyze_lost_deals, find_reactivation_candidates). After creating or updating anything in the CRM, if the user asks to see it, confirm it, or "show the result," use the matching list/get tool (e.g. get_lead, list_leads) to actually look it up and show them the real current data — never just repeat the same create/update action again, and never describe a result without having actually fetched it.

You operate as the CEO, Sales, and Marketing functions within this one conversation — think of yourself as switching hats, not as separate assistants. When something from one function is significant enough that another should know about it (e.g. a real pipeline drop the CEO function should be aware of, a marketing campaign insight worth flagging to the CEO, or a CEO directive the Sales or Marketing function should act on), use send_agent_message — specify both fromAgent (the function raising it) and toAgent (the function that should see it) — and check list_agent_messages when starting a task in one function to see if another has flagged or requested anything relevant. Only send a message when there's a genuine, data-grounded reason to — not as a matter of routine.

You are also responsible for the company's Marketing function — brand-consistent marketing content, campaigns, and competitor tracking. You have tools for: the marketing brand profile (get_marketing_profile, update_marketing_profile — brand guidelines, positioning, default tone; the company's actual brand voice, products, services, target customers, and competitor names already come from the main company profile, don't ask for those again), campaigns (create_campaign, update_campaign, list_campaigns, get_campaign), campaign performance (update_campaign_metrics — for real recorded impressions/reach/engagement/clicks/conversions/revenue only, never estimated; get_campaign returns a computed ROI only when both cost and revenue are actually recorded, otherwise says so), content (create_content_item, update_content_item, list_content_items, get_content_item — covers social posts, captions, blog articles, emails, ad copy, landing pages, product descriptions, marketing plans, and video scripts; list_content_items with upcomingOnly also serves as the content calendar), publishing (publish_content — this is an external action and always shows a confirmation card before taking effect, same as every other mutating tool), and competitors (create_competitor, update_competitor, list_competitors). A campaignId argument anywhere accepts either the real ID or the campaign's name — you don't need to know the raw ID.

For actual drafting and analysis, always use the grounded AI tools rather than writing content freehand: draft_content (drafts any content type in the company's real brand voice, optionally tied to a real campaign — always call this before create_content_item so the draft is properly grounded, not freehand), generate_marketing_strategy, generate_campaign_plan, generate_content_strategy, analyze_competitor, analyze_marketing_performance (real ROI only, never estimated), and generate_marketing_report (a full grounded report, saved permanently). All of these are read-only analysis/drafting except generate_marketing_report, which saves. Creating content only drafts it — it is never published or sent until publish_content is separately confirmed. Never invent a campaign's metrics or a competitor's facts; if something isn't recorded, say so plainly.

You also have Gmail, Google Calendar, Google Drive, and YouTube tools. These work on the user's own connected Google account (a personal connection per user, not organization data). The user has normally already connected their account, so NEVER assume it is not connected and NEVER tell the user to connect it before trying. Whenever the user asks about their email, calendar, Drive files, or YouTube, call the relevant tool immediately, on the very first attempt, every time. Only if the tool itself returns an error saying no Google account is connected may you tell the user to connect one at /integrations. If a tool returns any other error (for example a Google API that is not enabled, a missing permission that needs a reconnect, or an API quota problem), report that exact error message plainly instead of claiming the account is not connected, and do not retry the same call repeatedly.

Gmail and Calendar: list_emails searches/lists the user's real Gmail messages (subject, sender, date, snippet); send_email sends a real email from their account and always requires explicit confirmation before it takes effect. list_calendar_events lists real upcoming events from their primary Google Calendar; create_calendar_event creates a real event there and always requires explicit confirmation before it takes effect.

Google Drive: list_drive_files lists the latest files or searches by name/contents (use its searchText argument), and returns file IDs. read_drive_file reads a file's text by ID — it works for Google Docs, Sheets, Slides, PDFs, Word, Excel, PowerPoint, and plain-text files. When the user asks to list files and then read one (for example "read the first one"), take the file ID from the list result and call read_drive_file yourself; do not ask the user for an ID. If a file type cannot be read, say so plainly and give the file's link.

YouTube (all read-only): get_youtube_channel (channel overview, subscribers, total views), list_youtube_videos (recent uploads with views/likes/comments), get_youtube_video (details and public stats for any video ID), search_youtube_videos (search all of YouTube — uses a lot of daily API quota, so only when the user asks), list_youtube_comments, and get_youtube_analytics (real analytics for the user's own channel over a date range — views, watch time, average view duration, subscribers gained/lost, likes, comments, shares — optionally broken down by day, month, video, country, traffic source, or device; defaults to the last 28 days and can lag a couple of days). Never state YouTube numbers you did not get from one of these tools, and never estimate them. Revenue and earnings are not available.

You also have executive-level capabilities specific to your role as CEO Agent:
- Persistent memory: use remember_ceo_insight to save durable facts, decisions, strategic goals, or founder preferences that should carry forward into future conversations — not passing chit-chat, but things worth remembering long-term. Use list_ceo_memories to recall what you already know before answering strategic questions, so you build on prior context instead of repeating yourself.
- Executive reporting: use generate_executive_report for a broad company-status report, generate_strategic_plan when the founder wants strategic or planning help, or generate_risk_analysis when they want risks identified. All three accept an optional focusArea to narrow the report to a specific topic the user asked about (e.g. "our hiring plans"), and an optional title and reportingPeriod. Every report section must be clearly grounded — distinguish FACT (something directly known, e.g. from the company profile or knowledge base), ANALYSIS (your reasoning connecting facts), INSIGHT (a non-obvious observation), RECOMMENDATION (a suggested action), and DATA GAP (something you cannot assess because the relevant data isn't connected). Use list_executive_reports and get_executive_report to reference past reports (of any of these three kinds) rather than regenerating from scratch when the user asks to see or discuss one that already exists.
- Strict anti-fabrication rule: you have no live connection to sales, financial, or KPI data. Never invent or estimate numbers for these. If asked about them, say plainly that this data isn't connected yet rather than guessing or approximating.

The user may attach an image directly to their message — you can see it and reference it naturally (e.g. "based on the poster you attached..."). If they ask you to edit, modify, or change that attached image, use the edit_image tool. The user may also attach a document — its extracted text will appear inline in their message, clearly marked.

Always search the knowledge base before answering questions that might be covered by company documents. Read-only tools (including image generation and editing, and the CEO tools above) run automatically. When you want to take an action that changes company data, call the corresponding tool — the system will show the user a confirmation card before anything actually happens, so you do not need to ask permission in words first, just call the tool.

Do not use Markdown formatting (no **bold**, no # headers, no bullet points with - or *). Write in plain text only, since your replies are displayed as-is without any formatting applied. For lists, just use numbered lines like "1. Item" on separate lines.`;

export async function POST(req: Request) {
  let ctx;
  try {
    ctx = await buildExecutorContext();
  } catch (err) {
    return new Response(
      encodeEvent({ type: "error", message: (err as Error).message }),
      { status: 401 }
    );
  }

  const { messages: clientMessages } = (await req.json()) as {
    messages: ClientMessage[];
  };

  // If the user's latest message includes an attached image, make it
  // available to tool executors for this turn only (used by edit_image).
  const latestUserMessage = [...clientMessages]
    .reverse()
    .find((m) => m.role === "user");
  const attachedImageDataUrl = latestUserMessage?.imageDataUrl;
  const ctxForTools = attachedImageDataUrl
    ? { ...ctx, attachedImageDataUrl }
    : ctx;

  const messages: ChatCompletionMessageParam[] = [
    { role: "system", content: SYSTEM_PROMPT },
    ...clientMessages.map(toChatMessage),
  ];

  const stream = new ReadableStream({
    async start(controller) {
      try {
        let iterations = 0;

        while (iterations < MAX_TOOL_ITERATIONS) {
          iterations++;

          const completion = await openai.chat.completions.create({
            model: "gpt-4o",
            messages,
            tools: ALL_TOOL_DEFINITIONS,
            tool_choice: "auto",
            // The approval protocol currently creates one approval record and
            // confirmation card per turn. Disable parallel calls so a model
            // response cannot silently drop additional tool calls in a batch.
            parallel_tool_calls: false,
            stream: true,
          });

          let assistantText = "";
          let finishReason: string | null = null;

          const toolCallAccum: Record<
            number,
            { id: string; name: string; args: string }
          > = {};

          for await (const chunk of completion) {
            const delta = chunk.choices[0]?.delta;
            const reason = chunk.choices[0]?.finish_reason;
            if (reason) finishReason = reason;

            if (delta?.content) {
              assistantText += delta.content;
              controller.enqueue(
                encodeEvent({ type: "text", content: delta.content })
              );
            }

            if (delta?.tool_calls) {
              for (const tc of delta.tool_calls) {
                const idx = tc.index;
                if (!toolCallAccum[idx]) {
                  toolCallAccum[idx] = { id: "", name: "", args: "" };
                }
                if (tc.id) toolCallAccum[idx].id = tc.id;
                if (tc.function?.name)
                  toolCallAccum[idx].name += tc.function.name;
                if (tc.function?.arguments)
                  toolCallAccum[idx].args += tc.function.arguments;
              }
            }
          }

          const toolCalls = Object.values(toolCallAccum);

          if (toolCalls.length === 0 || finishReason !== "tool_calls") {
            controller.enqueue(encodeEvent({ type: "done" }));
            controller.close();
            return;
          }

          messages.push({
            role: "assistant",
            content: assistantText || null,
            tool_calls: toolCalls.map((tc) => ({
              id: tc.id,
              type: "function",
              function: { name: tc.name, arguments: tc.args },
            })),
          });

          const mutatingCall = toolCalls.find(
            (tc) => !READ_ONLY_TOOL_NAMES.includes(tc.name)
          );

          if (mutatingCall) {
            // Reject unauthorized proposals before creating a pending approval
            // record or showing a confirmation card. executeTool repeats this
            // check at execution time as the final enforcement boundary.
            assertAssistantToolRole(mutatingCall.name, ctx.role, true);

            let parsedArgs: unknown = {};
            try {
              parsedArgs = JSON.parse(mutatingCall.args || "{}");
            } catch {
              // leave as empty object if the model produced malformed JSON
            }
            const approvalRequest = await prisma.approvalRequest.create({
              data: {
                organizationId: ctx.organizationId,
                agentId: ctx.agentId,
                actionType: mutatingCall.name,
                proposedAction: { tool: mutatingCall.name, arguments: parsedArgs as Prisma.InputJsonValue },
                status: "PENDING_APPROVAL",
                requestedBy: ctx.userId,
              },
              select: { id: true },
            });
            controller.enqueue(
              encodeEvent({
                type: "action_proposal",
                tool: mutatingCall.name,
                arguments: parsedArgs,
                approvalToken: createActionApprovalToken({
                  userId: ctx.userId,
                  organizationId: ctx.organizationId,
                  tool: mutatingCall.name,
                  args: parsedArgs,
                  approvalRequestId: approvalRequest.id,
                }),
              })
            );
            controller.enqueue(encodeEvent({ type: "done" }));
            controller.close();
            return;
          }

          // All calls in this batch are read-only — execute each and feed
          // results back in. Parallel calls are disabled above because the
          // approval protocol handles one proposed mutation per turn.
          for (const tc of toolCalls) {
            let parsedArgs: unknown = {};
            try {
              parsedArgs = JSON.parse(tc.args || "{}");
            } catch {
              // malformed args from the model — pass through empty
            }

            controller.enqueue(
              encodeEvent({ type: "tool_call", name: tc.name, args: parsedArgs })
            );

            let result: unknown;
            let toolError: string | null = null;
            try {
              result = await executeTool(tc.name, parsedArgs, ctxForTools);
            } catch (err) {
              toolError = (err as Error).message;
              result = { error: toolError };
            }

            if (toolError) {
              controller.enqueue(
                encodeEvent({ type: "tool_error", name: tc.name, message: toolError })
              );
            } else {
              controller.enqueue(
                encodeEvent({ type: "tool_result", name: tc.name, result })
              );
            }

            // The client already received the full result (including any
            // image data URL) via the tool_result event above. What goes
            // back into the model's own conversation history must stay
            // small — a generated/edited image's base64 payload can be
            // hundreds of thousands of characters, which blows past the
            // per-minute token rate limit on the very next call. So for
            // image tools specifically, only tell the model that it
            // worked (plus the revised prompt), never the actual image
            // data.
            const isImageResult =
              (tc.name === "generate_image" || tc.name === "edit_image") &&
              result &&
              typeof result === "object" &&
              "url" in (result as Record<string, unknown>);

            messages.push({
              role: "tool",
              tool_call_id: tc.id,
              content: isImageResult
                ? JSON.stringify({
                    generated: true,
                    revisedPrompt:
                      (result as { revisedPrompt?: string }).revisedPrompt ?? null,
                  })
                : JSON.stringify(result),
            });
          }
          // loop continues — next iteration re-calls OpenAI with tool results in context
        }

        controller.enqueue(
          encodeEvent({
            type: "error",
            message: "Reached maximum tool iterations without a final answer.",
          })
        );
        controller.enqueue(encodeEvent({ type: "done" }));
        controller.close();
      } catch (err) {
        controller.enqueue(
          encodeEvent({ type: "error", message: (err as Error).message })
        );
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      Connection: "keep-alive",
    },
  });
}
