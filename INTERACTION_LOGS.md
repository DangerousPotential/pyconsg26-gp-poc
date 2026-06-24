# Interaction Logs

## Repository Link

My interaction evidence is documented in this file:

`INTERACTION_LOGS.md`

Related architecture and design evidence is documented in:

`ARCHITECTURE_WRITEUP.md`

The main implementation evidence is in:

- `backend/main.py`
- `src/App.tsx`
- `package.json`
- `backend/requirements.txt`

## Summary

I developed this project through an AI-human collaboration process. I defined the product direction, tested the generated outputs, judged whether the writing matched the General Paper standard I wanted, and repeatedly steered the AI system by refining the prompt rules. The AI helped me with ideation, architecture, implementation, phrasing, and generation logic.

The strongest interaction evidence is visible in the backend prompt architecture. The final prompts are not generic "write an essay" prompts. They show how I kept steering the AI: the system now requires GP-style argument structure, first-person judgement, topic sentences, consequence-based case studies, rebuttal logic, and a short conclusion with no new evidence.

## AI-Human Interaction Evidence

### Interaction Log 1: Defining The Product Goal

| Item | Evidence |
| --- | --- |
| My input | I wanted to build a GP writing tool that helps students generate essays, refine paragraphs, and create arguments or examples. |
| AI contribution | The AI helped me translate the idea into a product architecture with a React frontend, FastAPI backend, DeepSeek integration, and LangGraph workflow. |
| Result in repository | `src/App.tsx` defines the three studio modes: Essay Generator, Paragraph Synthesiser, and Random Paragraph. `backend/main.py` defines matching backend modes: `essay`, `paragraph`, and `random`. |

### Interaction Log 2: Moving From Single Prompt To Agentic Essay Generation

| Item | Evidence |
| --- | --- |
| My input | I wanted the essay output to follow the way a strong GP essay is built: planning, introduction, argument paragraphs, rebuttal, and conclusion. |
| AI contribution | The AI helped me turn this into separate writing agents instead of one monolithic generation prompt. |
| Result in repository | `backend/main.py` defines `PLANNER_AGENT`, `INTRO_AGENT`, `BODY_AGENT`, `REBUTTAL_AGENT`, `CONCLUSION_AGENT`, and `SUPERVISOR_AGENT`. |

This shows how my interaction with AI shaped the architecture directly. I was not only asking for an answer generator. I was steering the product toward a process-based essay system.

### Interaction Log 3: Refining The GP Essay Prompt

| Item | Evidence |
| --- | --- |
| My observation | Some early outputs could become generic, overly descriptive, or too dependent on examples. |
| My steering | I refined the style I wanted: mature GP voice, clear stand, evaluative reasoning, and examples explained through consequence. |
| AI contribution | The AI helped convert those preferences into explicit prompt constraints and agent instructions. |
| Result in repository | `backend/main.py` includes rules such as "Take a clear, defensible stand", "Each body paragraph and the rebuttal must begin with one clear topic sentence", "Each body paragraph and the rebuttal may use a maximum of two case studies", and "Most of each body paragraph and rebuttal should be personal voice: evaluation, judgement, and reasoning". |

### Interaction Log 4: Steering The Voice Of The Essay

| Item | Evidence |
| --- | --- |
| My observation | A purely neutral or impersonal essay voice did not match the GP style I wanted. |
| My steering | I wanted the essays to sound like a student making a mature argument, not like a detached summary. |
| AI contribution | The AI helped add first-person argumentative phrasing rules across the planner, paragraph, conclusion, and supervisor prompts. |
| Result in repository | `backend/main.py` repeatedly instructs agents to use grounded first-person judgement where natural, such as "I argue", "I believe", "I have shown", or "I have argued". |

### Interaction Log 5: Improving Paragraph Refinement

| Item | Evidence |
| --- | --- |
| My input | I did not want the product to only generate full essays. I also wanted it to improve a student's rough paragraph and explain what changed. |
| AI contribution | The AI helped design a paragraph refinement mode that returns both the refined paragraph and annotations. |
| Result in repository | `backend/main.py` requires paragraph mode to return JSON with `paragraph` and `annotations`. `src/App.tsx` parses that JSON and displays highlighted annotation popovers. |

### Interaction Log 6: Adding Current-Affairs Support

| Item | Evidence |
| --- | --- |
| My input | I wanted GP writing support to include current examples, not only generic arguments. |
| AI contribution | The AI helped add a random paragraph mode that searches for recent examples before synthesis. |
| Result in repository | `backend/main.py` includes `RANDOM_THEMES`, `search_duckduckgo`, `format_search_results`, and random paragraph generation logic. |

### Interaction Log 7: Making The AI Process Visible

| Item | Evidence |
| --- | --- |
| My input | I wanted the product to show students how the essay is being built instead of only returning a final answer. |
| AI contribution | The AI helped implement streamed stage events for planning, introduction, body paragraphs, rebuttal, conclusion, and final supervisor output. |
| Result in repository | `backend/main.py` emits `stage_start`, `stage_delta`, `stage_end`, `final_delta`, and `final` events. `src/App.tsx` displays generation stages and status updates in the studio UI. |

## Prompt Iteration Evidence

My prompt formation process can be summarised like this:

1. I tested an AI-generated GP essay or paragraph.
2. I compared the output against the essay standard I wanted.
3. I identified gaps such as weak stance, generic examples, missing consequence, excessive listing, weak rebuttal, or overlong conclusion.
4. I used AI help to convert those observations into concrete prompt rules.
5. I tested the next output and repeated the process.
6. The rules that worked were kept in the backend prompt definitions.

The final prompt rules visible in `backend/main.py` show this iteration. Important examples include:

- Clear thesis and defensible stand.
- Exact essay structure: Introduction, Body Paragraph 1, Body Paragraph 2, Body Paragraph 3, Rebuttal 1, Conclusion.
- Maximum of two case studies per body paragraph or rebuttal.
- Case studies must be explained through consequence and relevance.
- Most of the paragraph should be personal evaluation and judgement.
- Rebuttal must present the strongest opposing view before returning to the thesis.
- Conclusion must not introduce new examples or evidence.
- Output must avoid hidden planning notes and agent labels.

## Human-Human Collaboration Evidence

At the current stage, this repository mainly shows my solo work supported by AI. I do not currently have a committed folder containing external stakeholder meeting minutes, chat screenshots, or named teammate discussions.

However, the product direction still reflects stakeholder-aware thinking because I designed it around the needs of GP students who may need clearer essay planning, better examples, and visible feedback.

| Contributor / Stakeholder Role | Contribution |
| --- | --- |
| Me, as project owner | I defined the product problem: helping students improve GP essays without relying only on expensive one-to-one tuition. |
| Me, as project owner | I chose the target workflows: essay generation, paragraph refinement, and idea or argument generation. |
| Me, as project owner | I evaluated generated essays and refined the desired GP writing style. |
| Me, as project owner | I steered the prompt toward Singapore General Paper expectations, including mature voice, case studies, and rebuttal. |
| Potential student users | Their needs shaped the product requirements: clearer essay planning, better examples, and more visible feedback. |

If I collect more human-human collaboration evidence later, I should add it to the repository as a folder such as:

`interaction-evidence/`

## Contribution Breakdown

| Area | My Contribution | AI Contribution | Repository Evidence |
| --- | --- | --- | --- |
| Product concept | I defined GPS as a GP writing assistant for students. | The AI helped me structure the idea into product modes. | `src/App.tsx`, `ARCHITECTURE_WRITEUP.md` |
| Essay workflow | I steered the model toward GP essay structure and expectations. | The AI helped implement specialised agents and the LangGraph pipeline. | `backend/main.py` |
| Prompt design | I reviewed generated output and identified quality gaps. | The AI helped convert feedback into prompt constraints. | `backend/main.py` |
| Paragraph refinement | I wanted a mode that improves student writing, not only generates answers. | The AI helped add JSON annotation output and frontend annotation parsing. | `backend/main.py`, `src/App.tsx` |
| Current examples | I identified the need for fresh case studies. | The AI helped add DuckDuckGo-backed random paragraph generation. | `backend/main.py`, `backend/requirements.txt` |
| User interface | I chose a studio-like interaction model. | The AI helped build the React UI for modes, settings, streaming, and generated output. | `src/App.tsx`, `src/index.css` |
| Documentation | I requested architecture and interaction writeups. | The AI helped produce Markdown documentation with diagrams and evidence mapping. | `ARCHITECTURE_WRITEUP.md`, `INTERACTION_LOGS.md` |

## Evidence Statement

This document is my repository interaction log for the project. It records how I used AI as a collaborator and shows where the results of that collaboration appear in the codebase.

At this stage, the strongest evidence is implementation-based: the prompts, agents, streamed generation states, and product modes in the repository show how my feedback was converted into system behaviour. For stronger human-human evidence, I should later add dated meeting notes, user feedback, screenshots, or issue discussions if I collect them outside the codebase.
