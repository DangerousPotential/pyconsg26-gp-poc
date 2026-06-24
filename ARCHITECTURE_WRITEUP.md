# GPS Agentic GP Writing Architecture

## Product Overview

I built GPS as an AI-powered General Paper writing studio for students who need structured help with essay planning, paragraph refinement, and argument generation. I did not want it to behave like a normal chatbot where the student enters a question and receives one long answer. Instead, I designed it to break writing into smaller stages: planning the argument, drafting each section, checking the rebuttal, and polishing the final essay.

The main idea behind the product is that good GP writing is not just fluent English. It needs a clear stand, relevant examples, consequence-based analysis, rebuttal, and a mature personal voice. I tried to turn these GP requirements into actual system constraints and agent roles, so the AI follows a writing process instead of only generating text.

## Stack Used

The project uses a React frontend, a FastAPI backend, DeepSeek for language generation, LangGraph for the agentic essay workflow, and DuckDuckGo search for fresh examples in the random paragraph mode.

| Layer | Technology | Role |
| --- | --- | --- |
| Frontend | React 19, TypeScript, Vite | Studio interface, mode selection, settings controls, streamed output display |
| Styling | Tailwind CSS, custom CSS, Radix Slot, lucide-react | Responsive UI, buttons, icons, studio layout, product presentation |
| Backend | FastAPI, Uvicorn | API server, request validation, streaming responses, CORS |
| AI orchestration | LangGraph | Essay workflow as a staged graph of writing agents |
| LLM provider | DeepSeek Chat Completions API | Planner, paragraph writers, rebuttal, conclusion, supervisor, paragraph refinement |
| Search | DuckDuckGo through `ddgs` | Current-event examples for random GP paragraphs |
| Transport | JSON line streaming over HTTP | Sends status updates, stage output, and final answer progressively to the frontend |
| Configuration | `.env` with `DEEPSEEK_API_KEY` | Keeps model credentials outside the frontend |

```mermaid
flowchart LR
    User["Student / Human User"]
    UI["React + Vite Studio"]
    API["FastAPI Backend"]
    Router["Mode Router"]
    Essay["LangGraph Essay Pipeline"]
    Paragraph["Paragraph Refinement Prompt"]
    Random["Search-backed Random Paragraph"]
    Search["DuckDuckGo Search"]
    LLM["DeepSeek Chat API"]
    Output["Streamed Markdown / JSON Output"]

    User --> UI
    UI --> API
    API --> Router
    Router --> Essay
    Router --> Paragraph
    Router --> Random
    Random --> Search
    Essay --> LLM
    Paragraph --> LLM
    Random --> LLM
    LLM --> API
    API --> Output
    Output --> UI
```

## Core Product Modes

I built three main writing workflows.

### Essay Generator

The essay generator accepts a GP question and runs it through a LangGraph pipeline. I did not ask the model to produce the whole essay in one step. The backend first asks for a plan, then drafts the introduction, body paragraphs, rebuttal, and conclusion, before passing the assembled draft to a supervisor agent.

I chose this structure because GP essays are highly structured. A strong answer needs a thesis, paragraph sequence, case studies, opposing view, and final judgement. By giving each part its own agent, I could make the AI focus on one writing responsibility at a time.

### Paragraph Synthesiser

The paragraph mode accepts a GP question and a student draft paragraph. The model rewrites it into a more polished 220 to 280 word response and returns structured JSON with annotations. The frontend then uses those annotations to show why specific phrases improved.

I added this because I did not want the product to only produce finished answers. I wanted students to see how a weak paragraph can become sharper through clearer stance, stronger case-study use, better consequence, and more mature voice.

### Random Paragraph

The random paragraph mode takes a theme such as media, politics, science and technology, or environment. The backend searches for recent examples, formats the search results, and asks DeepSeek to synthesize them into a GP-style paragraph with citations.

I included this because GP writing often depends on fresh examples. This mode helps students convert current affairs into reusable argumentative material.

## How The Agentic AI Works

The essay workflow is agentic because I split the writing task across several specialised agents. Each agent has a role, instruction set, and token budget.

```mermaid
flowchart TD
    Start["GP Essay Question"]
    Planner["Essay Planner<br/>Thesis, stance, paragraph order, case studies"]
    Intro["Introduction Agent<br/>Context, tension, thesis"]
    Body1["Body Paragraph 1 Agent<br/>Topic sentence, case studies, evaluation"]
    Body2["Body Paragraph 2 Agent<br/>Develop second argument"]
    Body3["Body Paragraph 3 Agent<br/>Develop third argument"]
    Rebuttal["Rebuttal Agent<br/>Strong opposing view, then response"]
    Conclusion["Conclusion Agent<br/>Short final judgement, no new evidence"]
    Supervisor["Essay Supervisor<br/>Coherence, flow, final Markdown"]
    Final["Student-facing Essay"]

    Start --> Planner
    Planner --> Intro
    Intro --> Body1
    Body1 --> Body2
    Body2 --> Body3
    Body3 --> Rebuttal
    Rebuttal --> Conclusion
    Conclusion --> Supervisor
    Supervisor --> Final
```

Each agent receives the original question and the context it needs. For example, the body paragraph agents receive the writing plan, introduction, and previous body paragraphs. The rebuttal agent sees the main argument before it writes the opposing view. The supervisor receives the full draft and is told to preserve the structure while polishing the essay.

This makes the system more suitable for GP essays than a single prompt because it follows the way I would naturally build a GP essay:

- First, decide the stand.
- Then, decide the argument order.
- Then, write each paragraph with a clear purpose.
- Then, test the essay against an opposing view.
- Finally, revise for coherence and maturity.

## Why This Is Suited To GP Essays

General Paper essays reward judgement, balance, and clarity. A generic chatbot can produce fluent paragraphs, but it can also drift away from the question, over-list examples, weaken the stand, or write a conclusion that introduces new evidence.

I tried to avoid this by encoding GP-specific rules directly into the system prompts:

- The essay must take a clear, defensible stand.
- Body paragraphs and rebuttals must begin with one topic sentence.
- Each body paragraph and rebuttal can use at most two case studies.
- Examples must be explained through consequence and relevance.
- Most of the paragraph should be evaluation and personal judgement, not example dumping.
- The rebuttal must present the strongest opposing view before returning to the thesis.
- The conclusion must be shorter and must not introduce new examples.
- The final output must use clean Markdown with the exact essay structure.

These rules help the output feel closer to exam-ready GP work: structured, argumentative, example-aware, and mature in voice.

## How I Steered The AI

My role was not just to ask the AI to "write a GP essay". I steered it by repeatedly comparing the generated outputs against the essay style I wanted, then turning those observations into tighter prompt constraints.

For example, when the output sounded too generic, I adjusted the prompt to require a grounded first-person argumentative voice such as "I argue" or "I have shown". When paragraphs became too example-heavy, I refined the prompt so that most of each paragraph had to be personal evaluation and judgement. When conclusions introduced new examples, I added explicit rules to the conclusion and supervisor agents to prevent new evidence from appearing there.

In other words, I acted like a writing director:

- I observed what the model produced.
- I identified what did not match the GP standard I wanted.
- I added or sharpened the instructions.
- I tested the next output.
- I repeated the cycle until the essay shape became more reliable.

## Prompt Formation Through Continuous Refinement

The prompt was formed through an iterative feedback loop. Each generated essay or paragraph showed me what the next prompt needed to control.

```mermaid
flowchart LR
    Draft["AI Output"]
    Review["My Review"]
    Gap["Identify Gap<br/>voice, structure, examples, conclusion, rebuttal"]
    Prompt["Refine Prompt Rules"]
    Test["Generate Again"]
    Stable["Reliable Essay Pattern"]

    Draft --> Review
    Review --> Gap
    Gap --> Prompt
    Prompt --> Test
    Test --> Draft
    Test --> Stable
```

The final prompt design now has several layers.

### Shared Style Prompt

All modes inherit a common writing identity. I tell the model that it is GPS, a Singapore General Paper writing coach for pre-university students. This creates a consistent baseline: accurate, original, exam-ready help, with mature voice and careful case-study use.

### Mode-Specific Prompt

Each mode adds its own task definition. Essay mode demands the full essay structure. Paragraph mode demands JSON annotations and a specific word count. Random paragraph mode demands source-based examples and compact citations.

### Agent-Specific Prompt

In the essay workflow, each agent receives its own role. The planner does not write the essay. The introduction agent only writes the introduction. The body paragraph agent only writes one paragraph. The supervisor only revises the full draft.

### Human-Refined Constraints

The final layer consists of constraints I discovered through testing:

- Use first-person judgement where natural.
- Avoid impersonal meta-commentary about the composition.
- Do not list arguments mechanically.
- Do not overuse case studies.
- Explain consequences and relevance.
- Keep the conclusion short.
- Do not add new evidence in the conclusion.
- Preserve the exact Markdown structure.

These constraints came from continuously comparing the output I received with the output I actually wanted.

## Current Request Lifecycle

```mermaid
sequenceDiagram
    participant U as User
    participant F as React Studio
    participant B as FastAPI Backend
    participant G as LangGraph
    participant D as DeepSeek

    U->>F: Enter GP question and settings
    F->>B: POST /api/generate/stream
    B->>G: Start essay graph
    G->>D: Planner request
    D-->>G: Writing plan
    G-->>B: Stage update
    B-->>F: Stream planning output
    G->>D: Section agent requests
    D-->>G: Draft sections
    G-->>B: Stream section outputs
    B->>D: Supervisor request
    D-->>B: Final polished essay
    B-->>F: Stream final Markdown
    F-->>U: Display essay and generation stages
```

## Future Improvements

### Add A Dedicated Search API

The current version already experiments with DuckDuckGo search in the random paragraph mode. In the future, I would like to integrate a more robust Search API so the product can retrieve fresher, more reliable, and more controllable source material.

A Search API could support:

- Better source quality filtering.
- Date-aware retrieval for current affairs.
- Region-specific examples, especially Singapore and Southeast Asia.
- Citation metadata such as author, publisher, date, and URL.
- Source caching so common GP themes can be reused efficiently.
- Retrieval-augmented generation for full essays, not only random paragraphs.

The essay pipeline could then include a research stage before planning:

```mermaid
flowchart TD
    Question["GP Question"]
    SearchAPI["Search API"]
    Sources["Curated Source Pack"]
    Planner["Essay Planner"]
    Agents["Writing Agents"]
    Supervisor["Supervisor"]
    Essay["Final Essay With Source-aware Examples"]

    Question --> SearchAPI
    SearchAPI --> Sources
    Sources --> Planner
    Question --> Planner
    Planner --> Agents
    Agents --> Supervisor
    Supervisor --> Essay
```

### Add A Blog Feature

Another improvement I want to add is a blog feature that turns generated essays into stored website content. Instead of only generating an essay in the studio, I could let the user save selected outputs as blog posts.

This would allow GPS to build a public library of essays and paragraphs organised by GP theme.

Possible blog features:

- Save generated essays into a database or content folder.
- Add title, theme, tags, summary, and publication date.
- Store the original prompt, model settings, and final essay.
- Let users edit the essay before publishing.
- Generate SEO-friendly slugs for each essay.
- Display related essays by theme.
- Add a search and filter interface for students.
- Support draft and published states.

The future architecture could look like this:

```mermaid
flowchart LR
    Studio["Writing Studio"]
    Generated["Generated Essay"]
    Editor["Human Review / Edit"]
    Storage["Essay Storage"]
    Blog["Public Blog"]
    Search["Site Search"]

    Studio --> Generated
    Generated --> Editor
    Editor --> Storage
    Storage --> Blog
    Storage --> Search
    Search --> Blog
```

## Summary

I built GPS as a guided writing system rather than a generic AI chatbot. The frontend gives students a studio for essays, paragraphs, and examples. The backend routes each task to a specialised prompt or LangGraph workflow. DeepSeek handles the language generation, while my prompt constraints keep the output aligned with General Paper expectations.

The most important architectural choice was the agentic essay pipeline. By separating planning, drafting, rebuttal, conclusion, and supervision, GPS can produce essays that are more structured, more evaluative, and more teachable. I shaped this system by repeatedly comparing outputs against my desired GP essay standard and refining the prompts until the output became more consistent.

Future versions can be improved by adding a dedicated Search API for source-grounded essays and a blog feature that stores polished essays on the site for students to browse, learn from, and reuse as study material.
