import asyncio
import json
import os
import random
from dataclasses import dataclass
from typing import Any
from typing import Literal
from typing import TypedDict

import httpx
from ddgs import DDGS
from fastapi import FastAPI
from fastapi import HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from pydantic import BaseModel
from pydantic import Field
from dotenv import load_dotenv
from langgraph.graph import END
from langgraph.graph import START
from langgraph.graph import StateGraph

load_dotenv()

app = FastAPI(title="GPS Writing Service API")

app.add_middleware(
    CORSMiddleware,
    allow_origin_regex=r"http://(127\.0\.0\.1|localhost):517[0-9]",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


class StudioSettings(BaseModel):
    model: str = "deepseek-v4-flash"
    temperature: float = 1.0
    top_p: float = Field(default=0.9, alias="topP")
    max_tokens: int = Field(default=10000, alias="maxTokens")
    essay_length: str = Field(default="Balanced", alias="essayLength")
    tone: str = "Nuanced GP"
    case_study_region: str = Field(
        default="Singapore + Global",
        alias="caseStudyRegion",
    )


class GenerateRequest(BaseModel):
    mode: Literal["essay", "paragraph", "random"]
    prompt: str
    settings: StudioSettings


@dataclass(frozen=True)
class WritingAgent:
    name: str
    role: str
    instructions: str
    max_tokens: int


PLANNER_AGENT = WritingAgent(
    name="Essay Planner",
    role="Plans the response before drafting begins.",
    max_tokens=3500,
    instructions=(
        "Create a writing plan for a GP essay. Decide whether the response should use "
        "three supporting arguments and one opposing argument, or three opposing "
        "arguments and one supporting argument, depending on the stronger stance. "
        "Return clean Markdown with: thesis, stance, paragraph sequence, key case "
        "studies, and context each paragraph writer must preserve. Plan for a personal "
        "argumentative voice using first-person judgement where natural."
    ),
)

INTRO_AGENT = WritingAgent(
    name="Introduction Agent",
    role="Writes the introduction and thesis.",
    max_tokens=3000,
    instructions=(
        "Write only the introduction. Frame the question, define the key tension, "
        "and state a clear thesis. Use formal, elegant GP style. Prefer a grounded "
        "first-person argumentative voice such as 'I argue' or 'I believe' where "
        "natural. Do not use impersonal meta-commentary about the composition itself."
    ),
)

BODY_AGENT = WritingAgent(
    name="Body Paragraph Agent",
    role="Writes one body paragraph from the plan.",
    max_tokens=3500,
    instructions=(
        "Write only the assigned body paragraph. Start with exactly one clear topic "
        "sentence. Use at most two case studies. Most of the paragraph must be personal "
        "voice: evaluation, judgement, and reasoning that interprets the examples and "
        "brings them back to the central argument. Use first-person judgement where "
        "natural, but keep it formal. Do not write other paragraphs."
    ),
)

REBUTTAL_AGENT = WritingAgent(
    name="Rebuttal Agent",
    role="Writes the opposing argument and response.",
    max_tokens=3500,
    instructions=(
        "Write only Rebuttal 1. Start with exactly one clear topic sentence that "
        "presents the strongest opposing view. Use at most two case studies. Most of "
        "the paragraph must be personal voice: evaluation, judgement, and reasoning "
        "showing why the opposing view matters but does not overturn the main stand. "
        "Use first-person judgement where natural, but keep it formal."
    ),
)

CONCLUSION_AGENT = WritingAgent(
    name="Conclusion Agent",
    role="Writes the concluding judgement.",
    max_tokens=2500,
    instructions=(
        "Write only the conclusion. Keep it around half the length of a body paragraph. "
        "Do not introduce or develop case studies, examples, or new evidence. Weigh the "
        "argument, reaffirm the final stand, and end with a mature memorable closing "
        "sentence. Use a grounded first-person voice such as 'I have shown' or 'I have "
        "argued' where natural."
    ),
)

SUPERVISOR_AGENT = WritingAgent(
    name="Essay Supervisor",
    role="Oversees coherence and produces the final essay.",
    max_tokens=10000,
    instructions=(
        "You are the final supervisor. Revise the full draft for coherence, paragraph "
        "flow, logical consistency, GP elegance, accurate case-study links, and a "
        "single sustained stance. Preserve exactly this structure: Introduction, Body "
        "Paragraph 1, Body Paragraph 2, Body Paragraph 3, Rebuttal 1, Conclusion. "
        "Keep the conclusion around half the length of a body paragraph and do not add "
        "case studies, examples, or new evidence there. Use first-person argumentative "
        "phrasing where natural, such as 'I argue' and 'I have shown'. Avoid impersonal "
        "meta-commentary about the composition itself. "
        "Output only the polished essay in clean Markdown. Do not include a writing "
        "plan, notes, process commentary, or agent names."
    ),
)


class EssayState(TypedDict, total=False):
    question: str
    plan: str
    introduction: str
    body_1: str
    body_2: str
    body_3: str
    rebuttal: str
    conclusion: str


def shared_style_prompt(settings: StudioSettings) -> str:
    return (
        "You are GPS, a Singapore General Paper writing coach for pre-university "
        "students. Produce accurate, original, exam-ready help. Do not invent precise "
        "statistics. When using examples, name plausible case studies and explain their "
        "relevance. Keep the voice mature, balanced, and adaptable for student essays. "
        "Format the answer in clean Markdown with useful headings, bold emphasis only "
        "where it helps scanning, and readable paragraph spacing. Return only the "
        "student-facing final answer. Do not reveal planning notes, chain-of-thought, "
        "hidden reasoning, or analysis of the prompt."
        f"\nTone: {settings.tone}."
        f"\nEssay depth: {settings.essay_length}."
        f"\nCase study preference: {settings.case_study_region}."
    )


def system_prompt_for(mode: str, settings: StudioSettings) -> str:
    base = shared_style_prompt(settings)

    if mode == "essay":
        return (
            base
            + "\nTask: Given a GP question, generate a full essay using exactly this "
            "Markdown structure and these headings:"
            "\n# Introduction"
            "\n# Body Paragraph 1"
            "\n# Body Paragraph 2"
            "\n# Body Paragraph 3"
            "\n# Rebuttal 1"
            "\n# Conclusion"
            "\n\nContent rules:"
            "\n- Take a clear, defensible stand in the introduction."
            "\n- Use grounded first-person argumentative phrasing where natural, such as "
            "'I argue', 'I believe', 'I have shown', or 'I have argued'."
            "\n- Do not use impersonal meta-commentary about the composition itself."
            "\n- Each body paragraph and the rebuttal must begin with one clear topic sentence."
            "\n- Each body paragraph and the rebuttal may use a maximum of two case studies."
            "\n- Case studies must be explained through consequence and relevance, not merely named."
            "\n- Most of each body paragraph and rebuttal should be personal voice: evaluation, "
            "judgement, and reasoning that brings the examples back to the argument."
            "\n- The rebuttal should present the strongest opposing view, then evaluate why it "
            "does not overturn the central stand."
            "\n- The conclusion must be around half the length of a body paragraph and must "
            "not introduce or develop case studies, examples, or new evidence."
            "\n- Avoid listing. Write coherent, polished essay paragraphs."
            "\n- Do not add a writing plan, notes, agent labels, or extra sections."
        )

    if mode == "paragraph":
        return (
            base
            + "\nTask: Refine the student's existing argumentative-descriptive paragraph "
            "for the given GP question. Preserve the student's core stand where it is "
            "defensible, but sharpen the argument, upgrade the style, improve the case "
            "study use, and make the paragraph more persuasive. The revised paragraph "
            "must argue one clear position, not merely describe both sides. Use a formal, "
            "elegant, and mature essay style suitable for high-level English composition."
            "\nThe user prompt will contain both the question and the student's draft paragraph."
            "\nRequirements:"
            "\n1. Take a clear stance with a confident but sophisticated voice."
            "\n2. Use elegant but controlled vocabulary. Stay natural and convincing."
            "\n3. Use at most three elegant metaphors in total."
            "\n4. Include at least one serious, natural rhetorical question."
            "\n5. Use exactly two real-world case studies. You may retain, improve, replace, "
            "or add case studies from the student's draft. Each case study must include "
            "what happened, who or what was involved, the consequence, and a clear link "
            "back to the argument."
            "\n6. Do not merely mention examples. Explain consequences and prove the argument."
            "\n7. Follow this paragraph structure: opening claim, rhetorical question, "
            "case study 1 with consequence, analytical link, case study 2 with consequence, "
            "analytical link, strong concluding sentence with a memorable final metaphor."
            "\n8. Do not use semicolons. Do not use em dashes. Avoid cliches. Avoid sounding "
            "like a speech."
            "\n9. Use fluent, cohesive, varied sentences."
            "\n10. The refined paragraph itself must be about 220 to 280 words."
            "\n11. Output valid JSON only. Do not wrap it in Markdown fences. Use this exact shape:"
            '\n{"paragraph":"one refined paragraph only","annotations":[{"quote":"exact substring from paragraph","note":"short explanation of the improvement"}]}'
            "\n12. Provide 4 to 7 annotations. Each quote must be an exact, important substring "
            "from the refined paragraph. Each note should briefly explain what was improved, "
            "such as a clearer stance, stronger evaluation, more precise vocabulary, better "
            "case-study consequence, smoother link back to the argument, or more mature voice."
        )

    return (
        base
        + "\nTask: Generate one polished, adaptable General Paper paragraph from the "
        "provided DuckDuckGo search results. The paragraph should be argumentative, "
        "not a news summary. It must use at least two concrete real-world examples "
        "from the provided sources, explain consequences, and link each example back "
        "to a broader argument about the selected theme. Use a mature, nuanced GP "
        "voice with a clear topic sentence and strong personal evaluation."
        "\nOutput format:"
        "\nWrite one 220 to 280 word paragraph first, with no heading."
        "\n\nSources used:"
        "\n\nThen list 2 to 4 compact source citations using this exact format:"
        "\n- Title — URL"
        "\nDo not use Markdown heading syntax such as #, ##, or ### anywhere in this response."
        "\nDo not invent sources, dates, statistics, or URLs. If the search result is "
        "thin, keep the claim general and say what the source suggests rather than "
        "overstating it."
    )


async def call_deepseek(
    client: httpx.AsyncClient,
    api_key: str,
    settings: StudioSettings,
    system_prompt: str,
    user_prompt: str,
    max_tokens: int | None = None,
) -> str:
    payload = {
        "model": settings.model,
        "messages": [
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": user_prompt},
        ],
        "temperature": settings.temperature,
        "top_p": settings.top_p,
        "max_tokens": max_tokens or settings.max_tokens,
        "stream": False,
    }

    try:
        response = await client.post(
            "https://api.deepseek.com/chat/completions",
            headers={
                "Authorization": f"Bearer {api_key}",
                "Content-Type": "application/json",
            },
            json=payload,
        )
        response.raise_for_status()
    except httpx.HTTPStatusError as error:
        detail = error.response.text
        raise HTTPException(
            status_code=error.response.status_code,
            detail=f"DeepSeek request failed: {detail}",
        ) from error
    except httpx.HTTPError as error:
        raise HTTPException(
            status_code=502,
            detail=f"Unable to reach DeepSeek: {error}",
        ) from error

    data = response.json()
    message = data.get("choices", [{}])[0].get("message", {})
    output = (
        message.get("content")
        or message.get("text")
        or ""
    )

    if not output:
        raise HTTPException(
            status_code=502,
            detail="DeepSeek returned an empty response.",
        )

    return output


async def run_agent(
    client: httpx.AsyncClient,
    api_key: str,
    settings: StudioSettings,
    agent: WritingAgent,
    user_prompt: str,
) -> str:
    system_prompt = (
        shared_style_prompt(settings)
        + f"\nAgent: {agent.name}."
        + f"\nRole: {agent.role}"
        + f"\nInstructions: {agent.instructions}"
    )
    return await call_deepseek(
        client=client,
        api_key=api_key,
        settings=settings,
        system_prompt=system_prompt,
        user_prompt=user_prompt,
        max_tokens=min(agent.max_tokens, settings.max_tokens),
    )


async def generate_agentic_essay(
    client: httpx.AsyncClient,
    api_key: str,
    request: GenerateRequest,
) -> str:
    question = request.prompt.strip()
    settings = request.settings

    plan = await run_agent(
        client,
        api_key,
        settings,
        PLANNER_AGENT,
            (
                f"Essay question:\n{question}\n\n"
                "Plan the response paragraph by paragraph. It must have either "
                "three supporting arguments and one opposing argument, or three opposing "
                "arguments and one supporting argument. Choose the arrangement that best "
                "serves a clear, defensible stance. Plan a concise conclusion that has "
                "no new examples and uses grounded first-person judgement."
        ),
    )

    intro = await run_agent(
        client,
        api_key,
        settings,
        INTRO_AGENT,
        f"Essay question:\n{question}\n\nWriting plan:\n{plan}",
    )

    body_paragraphs: list[str] = []
    for paragraph_number in range(1, 5):
        previous_context = "\n\n".join(body_paragraphs)
        body_paragraph = await run_agent(
            client,
            api_key,
            settings,
            BODY_AGENT,
            (
                f"Essay question:\n{question}\n\n"
                f"Writing plan:\n{plan}\n\n"
                f"Introduction:\n{intro}\n\n"
                f"Previous body paragraphs:\n{previous_context or 'None yet.'}\n\n"
                f"Write body paragraph {paragraph_number} only. Follow the planned "
                "argument order and preserve the central stance. Use first-person "
                "judgement where natural. Do not use impersonal meta-commentary about "
                "the composition itself."
            ),
        )
        body_paragraphs.append(body_paragraph)

    conclusion = await run_agent(
        client,
        api_key,
        settings,
        CONCLUSION_AGENT,
        (
            f"Essay question:\n{question}\n\n"
            f"Writing plan:\n{plan}\n\n"
            f"Introduction:\n{intro}\n\n"
            f"Body paragraphs:\n{chr(10).join(body_paragraphs)}\n\n"
            "Write a short conclusion only. Keep it around half the length of a body "
            "paragraph. Do not add case studies, examples, or new evidence. Use a "
            "grounded first-person phrase such as 'I have shown' or 'I have argued' "
            "where natural."
        ),
    )

    draft = "\n\n".join([intro, *body_paragraphs, conclusion])

    return await run_agent(
        client,
        api_key,
        settings,
        SUPERVISOR_AGENT,
        (
            f"Essay question:\n{question}\n\n"
            f"Writing plan:\n{plan}\n\n"
            f"Agent draft:\n{draft}\n\n"
            "Supervise the entire essay. Ensure context is consistent across paragraphs, "
            "the argument order is clear, and the final output is polished Markdown. "
            "Use first-person argumentative phrasing where natural. Do not use impersonal "
            "meta-commentary about the composition itself. Keep the conclusion short "
            "and free of new examples."
        ),
    )


def stream_event(
    event_type: str,
    message: str,
    output: str | None = None,
    stage_id: str | None = None,
    title: str | None = None,
) -> str:
    payload = {"type": event_type, "message": message}

    if output is not None:
        payload["output"] = output

    if stage_id is not None:
        payload["stageId"] = stage_id

    if title is not None:
        payload["title"] = title

    return json.dumps(payload) + "\n"


def chunk_text(text: str, size: int = 90):
    for index in range(0, len(text), size):
        yield text[index : index + size]


RANDOM_THEMES = {
    "Media": [
        "latest news media misinformation regulation social media platforms",
        "latest news journalism trust social media artificial intelligence",
        "latest examples media censorship freedom of speech technology",
    ],
    "Politics and governance": [
        "latest news democracy elections governance accountability examples",
        "latest news government regulation public trust policy controversy",
        "latest examples political leadership governance crisis accountability",
    ],
    "Science and technology": [
        "latest news artificial intelligence ethics regulation society examples",
        "latest news science technology privacy surveillance society examples",
        "latest examples biotechnology climate technology ethical debate",
    ],
    "Environment": [
        "latest news climate policy environment corporate accountability examples",
        "latest news renewable energy government policy environmental tradeoffs",
        "latest examples climate change adaptation society governance",
    ],
}


def normalise_theme(theme: str) -> str:
    cleaned = theme.strip()

    if cleaned in RANDOM_THEMES:
        return cleaned

    lowered = cleaned.lower()
    for theme_name in RANDOM_THEMES:
        if lowered == theme_name.lower():
            return theme_name

    return random.choice(list(RANDOM_THEMES))


def search_duckduckgo(theme: str) -> list[dict[str, str]]:
    selected_theme = normalise_theme(theme)
    queries = random.sample(
        RANDOM_THEMES[selected_theme],
        k=len(RANDOM_THEMES[selected_theme]),
    )
    results: list[dict[str, Any]] = []

    with DDGS() as ddgs:
        for query in queries:
            try:
                results = list(
                    ddgs.news(
                        query,
                        region="wt-wt",
                        safesearch="moderate",
                        timelimit="m",
                        max_results=6,
                    )
                )
            except Exception:
                results = []

            if not results:
                try:
                    results = list(
                        ddgs.text(
                            query,
                            region="wt-wt",
                            safesearch="moderate",
                            timelimit="m",
                            max_results=6,
                        )
                    )
                except Exception:
                    continue

            if results:
                break

    cleaned_results: list[dict[str, str]] = []
    for result in results:
        title = str(result.get("title") or "").strip()
        body = str(result.get("body") or "").strip()
        url = str(result.get("href") or result.get("url") or result.get("source") or "").strip()
        published = str(result.get("date") or "").strip()

        if title and url:
            cleaned_results.append(
                {
                    "title": title,
                    "body": body,
                    "url": url,
                    "published": published,
                }
            )

    return cleaned_results[:5]


def format_search_results(results: list[dict[str, str]]) -> str:
    return "\n\n".join(
        (
            f"Source {index}: {result['title']}\n"
            f"URL: {result['url']}\n"
            f"Published: {result.get('published') or 'Not provided'}\n"
            f"Summary: {result.get('body') or 'No summary available.'}"
        )
        for index, result in enumerate(results, start=1)
    )


async def stream_deepseek_completion(
    client: httpx.AsyncClient,
    api_key: str,
    settings: StudioSettings,
    system_prompt: str,
    user_prompt: str,
    max_tokens: int,
):
    payload = {
        "model": settings.model,
        "messages": [
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": user_prompt},
        ],
        "temperature": settings.temperature,
        "top_p": settings.top_p,
        "max_tokens": max_tokens,
        "stream": True,
    }

    chunks: list[str] = []

    try:
        async with client.stream(
            "POST",
            "https://api.deepseek.com/chat/completions",
            headers={
                "Authorization": f"Bearer {api_key}",
                "Content-Type": "application/json",
            },
            json=payload,
        ) as response:
            response.raise_for_status()

            async for line in response.aiter_lines():
                if not line.startswith("data:"):
                    continue

                data = line.removeprefix("data:").strip()

                if data == "[DONE]":
                    break

                event = json.loads(data)
                delta = event.get("choices", [{}])[0].get("delta", {})
                content = delta.get("content") or delta.get("text") or ""

                if content:
                    chunks.append(content)
                    yield content
    except httpx.HTTPStatusError as error:
        detail = error.response.text
        raise HTTPException(
            status_code=error.response.status_code,
            detail=f"DeepSeek request failed: {detail}",
        ) from error
    except httpx.HTTPError as error:
        raise HTTPException(
            status_code=502,
            detail=f"Unable to reach DeepSeek: {error}",
        ) from error

    if not chunks:
        raise HTTPException(
            status_code=502,
            detail="DeepSeek returned an empty streamed response.",
        )


async def run_agent_streaming(
    client: httpx.AsyncClient,
    api_key: str,
    settings: StudioSettings,
    agent: WritingAgent,
    user_prompt: str,
):
    system_prompt = (
        shared_style_prompt(settings)
        + f"\nAgent: {agent.name}."
        + f"\nRole: {agent.role}"
        + f"\nInstructions: {agent.instructions}"
    )
    chunks: list[str] = []

    async for chunk in stream_deepseek_completion(
        client=client,
        api_key=api_key,
        settings=settings,
        system_prompt=system_prompt,
        user_prompt=user_prompt,
        max_tokens=min(agent.max_tokens, settings.max_tokens),
    ):
        chunks.append(chunk)
        yield chunk

    return


async def stream_agentic_essay(
    client: httpx.AsyncClient,
    api_key: str,
    request: GenerateRequest,
):
    question = request.prompt.strip()
    settings = request.settings

    async def plan_node(state: EssayState):
        output = await run_agent(
            client,
            api_key,
            settings,
            PLANNER_AGENT,
            (
                f"Essay question:\n{state['question']}\n\n"
                "Plan exactly this response structure: Introduction, Body Paragraph 1, "
                "Body Paragraph 2, Body Paragraph 3, Rebuttal 1, Conclusion. Establish "
                "a clear thesis, assign one main argument to each body paragraph, define "
                "the strongest opposing view for the rebuttal, and suggest no more than "
                "two case studies per body paragraph or rebuttal. Plan the conclusion as "
                "a short personal judgement with no new examples."
            ),
        )
        return {"plan": output}

    async def introduction_node(state: EssayState):
        output = await run_agent(
            client,
            api_key,
            settings,
            INTRO_AGENT,
            f"Essay question:\n{state['question']}\n\nWriting plan:\n{state['plan']}",
        )
        return {"introduction": output}

    async def body_node(state: EssayState, paragraph_number: int):
        previous = "\n\n".join(
            value
            for value in [
                state.get("body_1", ""),
                state.get("body_2", ""),
                state.get("body_3", ""),
            ][: paragraph_number - 1]
            if value
        )
        output = await run_agent(
            client,
            api_key,
            settings,
            BODY_AGENT,
            (
                f"Essay question:\n{state['question']}\n\n"
                f"Writing plan:\n{state['plan']}\n\n"
                f"Introduction:\n{state['introduction']}\n\n"
                f"Previous body paragraphs:\n{previous or 'None yet.'}\n\n"
                f"Write Body Paragraph {paragraph_number} only. Start with one topic "
                "sentence. Use at most two case studies. Make most of the paragraph "
                "personal voice: evaluation, judgement, and argument. Use first-person "
                "judgement where natural. Do not use impersonal meta-commentary about "
                "the composition itself."
            ),
        )
        return {f"body_{paragraph_number}": output}

    async def body_1_node(state: EssayState):
        return await body_node(state, 1)

    async def body_2_node(state: EssayState):
        return await body_node(state, 2)

    async def body_3_node(state: EssayState):
        return await body_node(state, 3)

    async def rebuttal_node(state: EssayState):
        output = await run_agent(
            client,
            api_key,
            settings,
            REBUTTAL_AGENT,
            (
                f"Essay question:\n{state['question']}\n\n"
                f"Writing plan:\n{state['plan']}\n\n"
                f"Introduction:\n{state['introduction']}\n\n"
                f"Body Paragraphs:\n{state['body_1']}\n\n{state['body_2']}\n\n{state['body_3']}\n\n"
                "Write Rebuttal 1 only. Start with one topic sentence. Use at most two "
                "case studies. Evaluate the opposing view in a personal, mature voice "
                "before returning to the thesis. Use first-person judgement where natural."
            ),
        )
        return {"rebuttal": output}

    async def conclusion_node(state: EssayState):
        output = await run_agent(
            client,
            api_key,
            settings,
            CONCLUSION_AGENT,
            (
                f"Essay question:\n{state['question']}\n\n"
                f"Writing plan:\n{state['plan']}\n\n"
                f"Draft so far:\n{state['introduction']}\n\n{state['body_1']}\n\n"
                f"{state['body_2']}\n\n{state['body_3']}\n\n{state['rebuttal']}\n\n"
                "Write a short conclusion only. Keep it around half the length of a body "
                "paragraph. Do not add case studies, examples, or new evidence. Use a "
                "grounded first-person phrase such as 'I have shown' or 'I have argued' "
                "where natural. Avoid impersonal meta-commentary about the composition itself."
            ),
        )
        return {"conclusion": output}

    graph_builder = StateGraph(EssayState)
    graph_builder.add_node("plan_step", plan_node)
    graph_builder.add_node("introduction_step", introduction_node)
    graph_builder.add_node("body_1_step", body_1_node)
    graph_builder.add_node("body_2_step", body_2_node)
    graph_builder.add_node("body_3_step", body_3_node)
    graph_builder.add_node("rebuttal_step", rebuttal_node)
    graph_builder.add_node("conclusion_step", conclusion_node)
    graph_builder.add_edge(START, "plan_step")
    graph_builder.add_edge("plan_step", "introduction_step")
    graph_builder.add_edge("introduction_step", "body_1_step")
    graph_builder.add_edge("body_1_step", "body_2_step")
    graph_builder.add_edge("body_2_step", "body_3_step")
    graph_builder.add_edge("body_3_step", "rebuttal_step")
    graph_builder.add_edge("rebuttal_step", "conclusion_step")
    graph_builder.add_edge("conclusion_step", END)
    graph = graph_builder.compile()

    stage_meta = {
        "plan_step": ("Planning", "Planning essay structure and stance."),
        "introduction_step": ("Introduction", "Writing the introduction."),
        "body_1_step": ("Body Paragraph 1", "Writing body paragraph 1."),
        "body_2_step": ("Body Paragraph 2", "Writing body paragraph 2."),
        "body_3_step": ("Body Paragraph 3", "Writing body paragraph 3."),
        "rebuttal_step": ("Rebuttal 1", "Writing the rebuttal."),
        "conclusion_step": ("Conclusion", "Writing the conclusion."),
    }
    field_by_node = {
        "plan_step": "plan",
        "introduction_step": "introduction",
        "body_1_step": "body_1",
        "body_2_step": "body_2",
        "body_3_step": "body_3",
        "rebuttal_step": "rebuttal",
        "conclusion_step": "conclusion",
    }
    final_state: EssayState = {"question": question}

    async for update in graph.astream({"question": question}, stream_mode="updates"):
        for node_name, node_update in update.items():
            title, message = stage_meta[node_name]
            stage_id = node_name
            content = node_update[field_by_node[node_name]]
            final_state.update(node_update)

            yield stream_event(
                "stage_start",
                message,
                stage_id=stage_id,
                title=title,
            )
            for chunk in chunk_text(content):
                yield stream_event(
                    "stage_delta",
                    "",
                    output=chunk,
                    stage_id=stage_id,
                    title=title,
                )
            yield stream_event(
                "stage_end",
                f"{title} complete.",
                stage_id=stage_id,
                title=title,
            )

    draft = "\n\n".join(
        [
            final_state["introduction"],
            final_state["body_1"],
            final_state["body_2"],
            final_state["body_3"],
            final_state["rebuttal"],
            final_state["conclusion"],
        ]
    )

    yield stream_event(
        "status",
        "Supervisor is polishing the full essay. Streaming final output now.",
    )

    supervisor_prompt = (
        f"Essay question:\n{question}\n\n"
        f"Writing plan:\n{final_state['plan']}\n\n"
        f"Draft:\n{draft}\n\n"
        "Revise this into the final essay. Preserve exactly these Markdown headings: "
        "# Introduction, # Body Paragraph 1, # Body Paragraph 2, # Body Paragraph 3, "
        "# Rebuttal 1, # Conclusion. Ensure every body paragraph and the rebuttal starts "
        "with a topic sentence, uses at most two case studies, and relies mainly on "
        "personal voice to evaluate examples and advance the argument. Use first-person "
        "argumentative phrasing where natural, such as 'I argue' and 'I have shown'. "
        "Avoid impersonal meta-commentary about the composition itself. Keep the "
        "conclusion around half the length of a body paragraph and do not add case "
        "studies, examples, or new evidence there. "
        "Output only the final essay."
    )
    supervisor_system = (
        shared_style_prompt(settings)
        + f"\nAgent: {SUPERVISOR_AGENT.name}."
        + f"\nRole: {SUPERVISOR_AGENT.role}"
        + f"\nInstructions: {SUPERVISOR_AGENT.instructions}"
    )
    final_chunks: list[str] = []
    async for chunk in stream_deepseek_completion(
        client=client,
        api_key=api_key,
        settings=settings,
        system_prompt=supervisor_system,
        user_prompt=supervisor_prompt,
        max_tokens=min(SUPERVISOR_AGENT.max_tokens, settings.max_tokens),
    ):
        final_chunks.append(chunk)
        yield stream_event("final_delta", "", output=chunk)

    yield stream_event("final", "Final essay ready.", "".join(final_chunks))


async def stream_single_completion(
    client: httpx.AsyncClient,
    api_key: str,
    request: GenerateRequest,
):
    labels = {
        "essay": "essay",
        "paragraph": "paragraph",
        "random": "random paragraph",
    }
    label = labels[request.mode]
    user_prompt = request.prompt.strip()

    yield stream_event("status", f"Streaming final {label} from DeepSeek.")

    if request.mode == "random":
        theme = normalise_theme(user_prompt)
        yield stream_event(
            "status",
            f"Searching DuckDuckGo for fresh examples on {theme}.",
        )
        search_results = await asyncio.to_thread(search_duckduckgo, theme)

        if not search_results:
            raise HTTPException(
                status_code=502,
                detail="DuckDuckGo did not return usable results for this theme.",
            )

        user_prompt = (
            f"Theme: {theme}\n\n"
            f"DuckDuckGo search results:\n{format_search_results(search_results)}\n\n"
            "Write a random but useful GP paragraph using these sources. The paragraph "
            "should help a student adapt the examples into future essays."
        )

    chunks: list[str] = []
    async for chunk in stream_deepseek_completion(
        client=client,
        api_key=api_key,
        settings=request.settings,
        system_prompt=system_prompt_for(request.mode, request.settings),
        user_prompt=user_prompt,
        max_tokens=request.settings.max_tokens,
    ):
        chunks.append(chunk)
        yield stream_event("final_delta", "", output=chunk)

    yield stream_event("final", f"Final {label} ready.", "".join(chunks))


@app.get("/api/features")
def features():
    return [
        {
            "title": "Essay Reviewing",
            "body": "GP-aware feedback on thesis clarity, evaluation, examples, and structure before your draft goes cold.",
        },
        {
            "title": "Essay Generating in minutes",
            "body": "Turn a question, topic, or rough position into a structured essay draft ready for refinement.",
        },
        {
            "title": "Idea / Argument Generating",
            "body": "Develop sharper claims, counterpoints, and Singapore-relevant examples for research-heavy prompts.",
        },
    ]


@app.post("/api/generate")
async def generate(request: GenerateRequest):
    api_key = os.getenv("DEEPSEEK_API_KEY", "").strip()

    if not api_key:
        raise HTTPException(
            status_code=400,
            detail="DEEPSEEK_API_KEY is missing from the backend .env file.",
        )

    if not request.prompt.strip():
        raise HTTPException(status_code=400, detail="Prompt cannot be empty.")

    async with httpx.AsyncClient(timeout=90) as client:
        output = await call_deepseek(
            client=client,
            api_key=api_key,
            settings=request.settings,
            system_prompt=system_prompt_for(request.mode, request.settings),
            user_prompt=request.prompt.strip(),
        )

    return {"output": output}


@app.post("/api/generate/stream")
async def generate_stream(request: GenerateRequest):
    api_key = os.getenv("DEEPSEEK_API_KEY", "").strip()

    if not api_key:
        raise HTTPException(
            status_code=400,
            detail="DEEPSEEK_API_KEY is missing from the backend .env file.",
        )

    if not request.prompt.strip():
        raise HTTPException(status_code=400, detail="Prompt cannot be empty.")

    async def event_generator():
        try:
            async with httpx.AsyncClient(timeout=180) as client:
                if request.mode == "essay":
                    async for event in stream_agentic_essay(client, api_key, request):
                        yield event
                else:
                    async for event in stream_single_completion(client, api_key, request):
                        yield event
        except HTTPException as error:
            yield stream_event("error", str(error.detail))
        except Exception as error:
            yield stream_event("error", f"Generation failed: {error}")

    return StreamingResponse(
        event_generator(),
        media_type="application/x-ndjson",
    )


@app.get("/api/paragraphs")
def paragraphs():
    return [
        {
            "theme": "Media",
            "title": "Attention as a Civic Resource",
            "question": "Can social media strengthen democracy?",
            "paragraph": "Social media can strengthen democracy only when it expands public reasoning rather than merely accelerating public reaction. In Singapore, where civic trust and social cohesion are treated as strategic assets, platforms can make policy debates more accessible, but they also reward outrage, selective evidence, and identity-based certainty. A nuanced view is therefore that social media is not inherently democratic; it becomes democratising when citizens learn to verify claims, engage opposing views, and resist the comfort of instant agreement.",
        },
        {
            "theme": "Environment",
            "title": "Pragmatism and Climate Responsibility",
            "question": "Should economic growth remain a priority in a climate crisis?",
            "paragraph": "Economic growth should remain a priority only if it is redefined around resilience rather than unchecked consumption. For land-scarce Singapore, climate adaptation is not an abstract moral cause but a practical condition for survival, visible in coastal protection plans and investments in greener infrastructure. The stronger argument is not that growth and sustainability are opposites, but that future growth loses legitimacy when it ignores the environmental costs passed to younger generations.",
        },
        {
            "theme": "Politics",
            "title": "The Limits of Popular Will",
            "question": "Is democracy always the best form of government?",
            "paragraph": "Democracy is valuable because it gives citizens a voice, but it should not be romanticised as a guarantee of wise outcomes. Elections can express public will while still being shaped by misinformation, short-term anger, or charismatic leadership. The more defensible position is that democracy works best when paired with strong institutions, civic education, and a political culture that prizes accountability over applause.",
        },
        {
            "theme": "Governance",
            "title": "Trust in an Age of Scrutiny",
            "question": "Should governments be given more power during crises?",
            "paragraph": "Governments may need expanded powers during crises, but such powers must be temporary, transparent, and open to scrutiny. Singapore's pandemic response showed the value of coordinated public authority, yet it also reminded citizens that effectiveness should not remove the need for accountability. A balanced argument recognises that trust is not blind obedience; it is sustained when power is exercised with clarity, restraint, and a credible path back to normal limits.",
        },
    ]


@app.get("/api/health")
def health():
    return {"status": "ok"}
