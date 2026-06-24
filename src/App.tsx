import { CSSProperties, FormEvent, useEffect, useMemo, useState } from "react";
import {
  ArrowUpRight,
  BookOpenText,
  ChevronDown,
  FileCheck2,
  FileText,
  Library,
  Loader2,
  PenLine,
  Settings2,
  SlidersHorizontal,
  Sparkles,
  Wand2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import Lightfall from "@/components/Lightfall";

type ExploreMode = "essay" | "paragraph" | "random";

type GenerateResponse = {
  output: string;
};

type StreamEvent = {
  type:
    | "status"
    | "stage_start"
    | "stage_delta"
    | "stage_end"
    | "final_delta"
    | "final"
    | "error";
  message: string;
  output?: string;
  stageId?: string;
  title?: string;
};

const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL ?? "http://127.0.0.1:8000";

type GenerationStage = {
  id: string;
  title: string;
  content: string;
  status: "active" | "complete";
  isExpanded: boolean;
};

type ParagraphAnnotation = {
  quote: string;
  note: string;
};

type ParagraphRefinement = {
  paragraph: string;
  annotations: ParagraphAnnotation[];
};

type StudioSettings = {
  model: string;
  temperature: number;
  topP: number;
  maxTokens: number;
  essayLength: string;
  tone: string;
  caseStudyRegion: string;
};

const landingCards = [
  {
    title: "Essay Reviewing",
    body: "GP-aware feedback on thesis clarity, evaluation, examples, and structure before your draft goes cold.",
    icon: FileCheck2,
  },
  {
    title: "Essay Generating in minutes",
    body: "Turn a question, topic, or rough position into a structured essay draft ready for refinement.",
    icon: PenLine,
  },
  {
    title: "Idea / Argument Generating",
    body: "Develop sharper claims, counterpoints, and Singapore-relevant examples for research-heavy prompts.",
    icon: Sparkles,
  },
];

const exploreModes = [
  {
    id: "essay" as const,
    label: "Essay Generator",
    body: "Use a LangGraph essay pipeline, then stream the supervisor-polished final essay.",
    icon: FileText,
  },
  {
    id: "paragraph" as const,
    label: "Paragraph Synthesiser",
    body: "Paste a student paragraph and the GP question, then refine it into a polished 220-280 word paragraph.",
    icon: PenLine,
  },
  {
    id: "random" as const,
    label: "Random Paragraph",
    body: "Search live examples on a GP theme, then generate a paragraph students can adapt.",
    icon: Wand2,
  },
];

const randomThemes = [
  "Media",
  "Politics and governance",
  "Science and technology",
  "Environment",
];

const promptPlaceholders: Record<ExploreMode, string> = {
  essay:
    "Example: To what extent should governments regulate social media? The planner will choose 3 supporting arguments and 1 opposing argument, or the reverse.",
  paragraph:
    "Paste the paragraph you want refined. The question sits in the short field above.",
  random:
    "Choose a theme, then let DuckDuckGo find fresh real-world examples.",
};

const defaultPrompts: Record<ExploreMode, string> = {
  essay: "To what extent should governments regulate social media?",
  paragraph:
    "Morals can sometimes make the world seem less exciting because they limit what people can do. However, they are important because without morals, people may hurt others for their own benefit. For example, whistleblowers may be punished even though they are trying to tell the truth. This shows that morals are not dull, but necessary.",
  random: "Media",
};

const defaultParagraphQuestion = "Morals make the world go dull.";

const defaultSettings: StudioSettings = {
  model: "deepseek-v4-flash",
  temperature: 1.0,
  topP: 0.9,
  maxTokens: 10000,
  essayLength: "Balanced",
  tone: "Nuanced GP",
  caseStudyRegion: "Singapore + Global",
};

function SiteNav({ active }: { active?: "home" | "architecture" }) {
  return (
    <nav className="linear-nav">
      <a href="/" className="linear-logo" aria-label="GPS home">
        <span className="linear-logo-mark">GPS</span>
        <span>
          GPS<sup>®</sup>
        </span>
      </a>

      <div className="linear-nav-links">
        <a href="/studio">Studio</a>
        <a
          className={active === "architecture" ? "is-active" : ""}
          href="/architecture"
        >
          Architecture
        </a>
      </div>

      <Button asChild variant="glass" size="pill">
        <a href="/studio">
          Open Studio
          <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
        </a>
      </Button>
    </nav>
  );
}

function renderInlineMarkdown(text: string) {
  const parts = text.split(/(\*\*[^*]+\*\*|\*[^*]+\*)/g);

  return parts.map((part, index) => {
    if (part.startsWith("**") && part.endsWith("**")) {
      return <strong key={index}>{part.slice(2, -2)}</strong>;
    }

    if (part.startsWith("*") && part.endsWith("*")) {
      return <em key={index}>{part.slice(1, -1)}</em>;
    }

    return part;
  });
}

function sentenceSnippet(sentence: string, maxLength = 130) {
  const trimmed = sentence.trim();

  if (trimmed.length <= maxLength) {
    return trimmed;
  }

  const shortened = trimmed.slice(0, maxLength);
  const lastSpace = shortened.lastIndexOf(" ");

  return trimmed.slice(0, lastSpace > 48 ? lastSpace : maxLength).trim();
}

function createFallbackAnnotations(paragraph: string): ParagraphAnnotation[] {
  const sentences = paragraph.match(/[^.!?]+[.!?]+/g) ?? [paragraph];
  const annotations: ParagraphAnnotation[] = [];
  const addAnnotation = (quote: string, note: string) => {
    const cleanedQuote = sentenceSnippet(quote);

    if (
      cleanedQuote &&
      paragraph.includes(cleanedQuote) &&
      !annotations.some((annotation) => annotation.quote === cleanedQuote)
    ) {
      annotations.push({ quote: cleanedQuote, note });
    }
  };

  const opening = sentences[0];
  if (opening) {
    addAnnotation(
      opening,
      "This opening makes the stance clearer and more mature instead of sounding neutral.",
    );
  }

  const rhetoricalQuestion = sentences.find((sentence) => sentence.includes("?"));
  if (rhetoricalQuestion) {
    addAnnotation(
      rhetoricalQuestion,
      "This rhetorical question deepens the argument by inviting judgement, not just description.",
    );
  }

  const firstCaseStudy =
    sentences.find((sentence) => /consider|singapore|crisis|act|where/i.test(sentence)) ??
    sentences[2];
  if (firstCaseStudy) {
    addAnnotation(
      firstCaseStudy,
      "This adds concrete case-study context so the paragraph is supported by real-world evidence.",
    );
  }

  const consequence = sentences.find((sentence) =>
    /consequence|impact|led|galvanised|transformation|helped|therefore|this did/i.test(
      sentence,
    ),
  );
  if (consequence) {
    addAnnotation(
      consequence,
      "This explains consequence and impact, which helps the example prove the argument.",
    );
  }

  const secondCaseStudy = sentences.find((sentence) =>
    /global|south africa|apartheid|movement|nations|activists/i.test(sentence),
  );
  if (secondCaseStudy) {
    addAnnotation(
      secondCaseStudy,
      "This broadens the paragraph with a second case study and gives the argument wider relevance.",
    );
  }

  const closing = sentences.at(-1);
  if (closing) {
    addAnnotation(
      closing,
      "This closing uses personal voice and a memorable image to end with conviction.",
    );
  }

  return annotations.slice(0, 6);
}

function extractJsonStringField(raw: string, field: string) {
  const pattern = new RegExp(`"${field}"\\s*:\\s*"((?:\\\\.|[^"\\\\])*)"`, "s");
  const match = raw.match(pattern);

  if (!match) {
    return "";
  }

  try {
    return JSON.parse(`"${match[1]}"`) as string;
  } catch {
    return match[1].replace(/\\"/g, '"').replace(/\\n/g, "\n");
  }
}

function parseParagraphRefinement(raw: string): ParagraphRefinement {
  const cleaned = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "");
  const jsonStart = cleaned.indexOf("{");
  const jsonEnd = cleaned.lastIndexOf("}");
  const jsonCandidate =
    jsonStart >= 0 && jsonEnd > jsonStart
      ? cleaned.slice(jsonStart, jsonEnd + 1)
      : cleaned;

  try {
    const parsed = JSON.parse(jsonCandidate) as Partial<ParagraphRefinement>;
    const paragraph =
      typeof parsed.paragraph === "string" ? parsed.paragraph.trim() : cleaned;
    const annotations = Array.isArray(parsed.annotations)
      ? parsed.annotations
          .filter(
            (item): item is ParagraphAnnotation =>
              typeof item?.quote === "string" &&
              Boolean(item.quote.trim()) &&
              typeof item?.note === "string" &&
              Boolean(item.note.trim()),
          )
          .map((item) => ({
            quote: item.quote.trim(),
            note: item.note.trim(),
          }))
      : [];
    const usableAnnotations = annotations.filter((annotation) =>
      paragraph.includes(annotation.quote),
    );

    return {
      paragraph,
      annotations: usableAnnotations.length
        ? usableAnnotations
        : createFallbackAnnotations(paragraph),
    };
  } catch {
    const extractedParagraph = extractJsonStringField(cleaned, "paragraph").trim();
    const paragraph = extractedParagraph || cleaned;

    return {
      paragraph,
      annotations: createFallbackAnnotations(paragraph),
    };
  }
}

function AnnotatedParagraph({ refinement }: { refinement: ParagraphRefinement }) {
  const segments: Array<
    | { kind: "text"; text: string }
    | { kind: "annotation"; text: string; note: string }
  > = [];
  let cursor = 0;
  const orderedAnnotations = refinement.annotations
    .map((annotation) => ({
      ...annotation,
      index: refinement.paragraph.indexOf(annotation.quote),
    }))
    .filter((annotation) => annotation.index >= 0)
    .sort((first, second) => first.index - second.index);

  orderedAnnotations.forEach((annotation) => {
    if (annotation.index < cursor) {
      return;
    }

    if (annotation.index > cursor) {
      segments.push({
        kind: "text",
        text: refinement.paragraph.slice(cursor, annotation.index),
      });
    }

    segments.push({
      kind: "annotation",
      text: annotation.quote,
      note: annotation.note,
    });
    cursor = annotation.index + annotation.quote.length;
  });

  if (cursor < refinement.paragraph.length) {
    segments.push({
      kind: "text",
      text: refinement.paragraph.slice(cursor),
    });
  }

  return (
    <div className="annotated-paragraph">
      <p>
        {segments.map((segment, index) => {
          if (segment.kind === "text") {
            return segment.text;
          }

          return (
            <span className="annotation-anchor" key={`${segment.text}-${index}`}>
              <button className="annotation-highlight" type="button">
                {segment.text}
              </button>
              <span className="annotation-popover" role="tooltip">
                {segment.note}
              </span>
            </span>
          );
        })}
      </p>
      {refinement.annotations.length > 0 ? (
        <p className="annotation-hint">
          Hover or focus highlighted phrases to see what was improved.
        </p>
      ) : null}
    </div>
  );
}

function MarkdownEssay({ content }: { content: string }) {
  const blocks = content.trim().split(/\n{2,}/);

  return (
    <div className="markdown-essay">
      {blocks.map((block, index) => {
        const trimmed = block.trim();

        if (!trimmed) {
          return null;
        }

        if (trimmed.startsWith("### ")) {
          return <h3 key={index}>{renderInlineMarkdown(trimmed.slice(4))}</h3>;
        }

        if (trimmed.startsWith("## ")) {
          return <h2 key={index}>{renderInlineMarkdown(trimmed.slice(3))}</h2>;
        }

        if (trimmed.startsWith("# ")) {
          return <h1 key={index}>{renderInlineMarkdown(trimmed.slice(2))}</h1>;
        }

        const lines = trimmed.split("\n");
        const isList = lines.every((line) => /^[-*]\s+/.test(line.trim()));
        const isNumberedList = lines.every((line) => /^\d+\.\s+/.test(line.trim()));

        if (isList) {
          return (
            <ul key={index}>
              {lines.map((line) => (
                <li key={line}>{renderInlineMarkdown(line.replace(/^[-*]\s+/, ""))}</li>
              ))}
            </ul>
          );
        }

        if (isNumberedList) {
          return (
            <ol key={index}>
              {lines.map((line) => (
                <li key={line}>
                  {renderInlineMarkdown(line.replace(/^\d+\.\s+/, ""))}
                </li>
              ))}
            </ol>
          );
        }

        return <p key={index}>{renderInlineMarkdown(trimmed)}</p>;
      })}
    </div>
  );
}

function LandingPage() {
  const previewRows = [
    ["GP-204", "Plan three claims for social media regulation", "In progress"],
    ["GP-118", "Refine paragraph with consequence-led examples", "Review"],
    ["GP-077", "Source media case studies from recent news", "Done"],
  ];
  const generatedEssayLines = [
    "Introduction frames the question as a tension between civic safety and expressive freedom.",
    "Body Paragraph 1 evaluates misinformation through public trust and electoral integrity.",
    "Body Paragraph 2 weighs privacy harms against platform accountability.",
    "Rebuttal tests censorship risk before returning to a bounded regulatory stance.",
    "Supervisor pass polishes the final essay for flow, nuance, and adaptable GP voice.",
  ];

  return (
    <main className="linear-page min-h-screen text-[#f7f8f8]">
      <SiteNav active="home" />

      <section className="linear-hero">
        <div className="hero-ferrofluid" aria-hidden="true">
          <Lightfall
            backgroundColor="#08090a"
            backgroundGlow={0.34}
            className="hero-lightfall"
            colors={["#e4f222", "#5e6ad2", "#02b8cc"]}
            density={0.96}
            dpr={1}
            glow={1.08}
            mixBlendMode="screen"
            mouseInteraction
            mouseRadius={0.72}
            mouseStrength={0.5}
            opacity={0.72}
            speed={0.42}
            streakCount={7}
            streakLength={1.55}
            streakWidth={0.92}
            twinkle={0.72}
            zoom={3.4}
          />
        </div>
        <div className="linear-hero-copy">
          <a href="/studio" className="linear-announcement">
            <span />
            Agentic GP writing studio is live
            <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
          </a>
          <h1>Command the argument before the essay begins.</h1>
          <p>
            GPS helps Singapore General Paper students plan defensible
            essays, refine paragraphs, and source current case studies inside a
            compact AI writing cockpit.
          </p>
          <div className="linear-hero-actions">
            <Button asChild size="hero">
              <a href="/studio">
                Launch Writing Studio
                <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
              </a>
            </Button>
            <span className="linear-meta">DEEPSEEK / LANGGRAPH / DDG</span>
          </div>
        </div>

        <div className="product-preview-card" aria-label="GPS product preview">
          <div className="product-preview-topbar">
            <div>
              <span className="preview-kicker">VEL-026</span>
              <h2>Argument Pipeline</h2>
            </div>
            <span className="status-pill is-live">
              <span />
              Live
            </span>
          </div>
          <div className="preview-grid">
            <section className="preview-panel">
              <p className="preview-label">Explore</p>
              {exploreModes.map((item) => (
                <div className="preview-nav-row" key={item.id}>
                  <item.icon className="h-4 w-4" aria-hidden="true" />
                  <span>{item.label}</span>
                </div>
              ))}
            </section>
            <section className="preview-panel preview-main">
              <div className="preview-input">
                To what extent should governments regulate social media?
              </div>
              <div className="preview-rows">
                {previewRows.map(([id, title, status]) => (
                  <article className="issue-row" key={id}>
                    <span className="issue-id">{id}</span>
                    <strong>{title}</strong>
                    <span className="status-pill">
                      <span />
                      {status}
                    </span>
                  </article>
                ))}
              </div>
            </section>
          </div>
        </div>

        <section className="generation-scroll-section" aria-label="Essay generation preview">
          <div className="generation-scroll-copy">
            <span className="preview-kicker">SCROLL / GENERATE</span>
            <h2>Watch the essay assemble as the argument moves.</h2>
            <p>
              Each stage sharpens a different layer: stance, case studies,
              rebuttal, and final voice.
            </p>
          </div>
          <div className="generation-terminal">
            <div className="generation-terminal-bar">
              <span className="status-pill is-live">
                <span />
                Streaming
              </span>
              <span className="issue-id">VEL-GEN-144</span>
            </div>
            <div className="generation-lines">
              {generatedEssayLines.map((line, index) => (
                <p
                  className="generation-line"
                  key={line}
                  style={{ "--line-index": index } as CSSProperties}
                >
                  <span>{String(index + 1).padStart(2, "0")}</span>
                  {line}
                </p>
              ))}
            </div>
          </div>
        </section>

        <div className="linear-logo-strip" aria-label="Feature coverage">
          <span>Essay planning</span>
          <span>Paragraph synthesis</span>
          <span>Live examples</span>
          <span>Supervisor pass</span>
        </div>

        <div className="linear-feature-grid">
          {landingCards.map((feature) => {
            const Icon = feature.icon;

            return (
              <article key={feature.title} className="linear-feature-card">
                <Icon className="h-4 w-4" aria-hidden="true" />
                <h2>{feature.title}</h2>
                <p>{feature.body}</p>
              </article>
            );
          })}
        </div>
      </section>
    </main>
  );
}

function ArchitecturePage() {
  const architectureSteps = [
    {
      id: "01",
      title: "Student intent enters the studio",
      body: "A student starts with a GP question, a rough paragraph, or a broad theme. GPS turns that small input into a structured writing task instead of asking the student to already know what a good essay plan looks like.",
    },
    {
      id: "02",
      title: "The backend chooses the right writing workflow",
      body: "Essay generation uses a LangGraph pipeline with separate planning, paragraph, rebuttal, conclusion, and supervisor stages. Paragraph refinement uses a focused DeepSeek prompt with annotation output. Random Paragraph searches recent DuckDuckGo sources before synthesis.",
    },
    {
      id: "03",
      title: "DeepSeek drafts with GP constraints",
      body: "The model is not asked to simply write more. It is constrained to use topic sentences, personal voice, case-study consequences, rebuttal logic, and a final supervisor pass so students see how argument quality is assembled.",
    },
    {
      id: "04",
      title: "The interface teaches the process",
      body: "Intermediate agent outputs, hover notes, streaming status, and source citations help the student inspect how a paragraph or essay improved instead of treating the AI answer as a black box.",
    },
  ];

  return (
    <main className="linear-page min-h-screen text-[#f7f8f8]">
      <SiteNav active="architecture" />

      <section className="architecture-page">
        <div className="architecture-hero">
          <span className="preview-kicker">GPS / GP SKILL</span>
          <h1>Planning assistance for students who want agency before tuition.</h1>
          <p>
            GPS exists to help General Paper students practise the moves that
            usually happen inside expensive consultation sessions: clarifying a
            stand, finding relevant examples, building paragraph logic, and
            revising with a mature voice.
          </p>
        </div>

        <section className="architecture-card architecture-intent">
          <div>
            <span className="preview-kicker">INTENT</span>
            <h2>Not a shortcut. A thinking scaffold.</h2>
          </div>
          <p>
            The project is designed for students who may not have access to
            regular tuition, but still need feedback-like guidance. GPS gives
            them a place to test ideas, generate essay plans, study paragraph
            structure, and adapt current examples for future prompts. The aim is
            to make good GP thinking more inspectable, repeatable, and less
            dependent on paid one-to-one help.
          </p>
        </section>

        <section className="architecture-grid">
          {architectureSteps.map((step) => (
            <article className="architecture-step" key={step.id}>
              <span className="issue-id">{step.id}</span>
              <h2>{step.title}</h2>
              <p>{step.body}</p>
            </article>
          ))}
        </section>

        <section className="architecture-card">
          <div>
            <span className="preview-kicker">SYSTEM FLOW</span>
            <h2>How a request moves through GPS</h2>
          </div>
          <div className="architecture-flow">
            <span>Prompt</span>
            <span>Mode router</span>
            <span>LangGraph / DeepSeek / DuckDuckGo</span>
            <span>Supervisor or annotation pass</span>
            <span>Student-facing output</span>
          </div>
        </section>
      </section>
    </main>
  );
}

function StudioPage() {
  const [mode, setMode] = useState<ExploreMode>("essay");
  const [prompt, setPrompt] = useState(defaultPrompts.essay);
  const [paragraphQuestion, setParagraphQuestion] = useState(defaultParagraphQuestion);
  const [paragraphDraft, setParagraphDraft] = useState(defaultPrompts.paragraph);
  const [randomTheme, setRandomTheme] = useState(defaultPrompts.random);
  const [settings, setSettings] = useState<StudioSettings>(defaultSettings);
  const [output, setOutput] = useState("");
  const [paragraphRefinement, setParagraphRefinement] =
    useState<ParagraphRefinement | null>(null);
  const [generationEvents, setGenerationEvents] = useState<string[]>([]);
  const [generationStages, setGenerationStages] = useState<GenerationStage[]>([]);
  const [isGenerating, setIsGenerating] = useState(false);
  const [error, setError] = useState("");

  const modeConfig = useMemo(
    () => exploreModes.find((item) => item.id === mode) ?? exploreModes[0],
    [mode],
  );
  const requestPrompt =
    mode === "paragraph"
      ? `Question:\n${paragraphQuestion.trim()}\n\nStudent paragraph:\n${paragraphDraft.trim()}`
      : mode === "random"
        ? randomTheme
      : prompt.trim();
  const canGenerate =
    mode === "paragraph"
      ? Boolean(paragraphQuestion.trim() && paragraphDraft.trim())
      : mode === "random"
        ? Boolean(randomTheme)
      : Boolean(prompt.trim());
  const generationLabel =
    mode === "essay"
      ? "Running LangGraph essay pipeline"
      : mode === "random"
        ? "Searching and generating a random paragraph"
        : "Streaming DeepSeek response";

  function updateSetting<Key extends keyof StudioSettings>(
    key: Key,
    value: StudioSettings[Key],
  ) {
    setSettings((current) => ({
      ...current,
      [key]: value,
    }));
  }

  function selectMode(nextMode: ExploreMode) {
    setMode(nextMode);
    setPrompt(defaultPrompts[nextMode]);
    if (nextMode === "paragraph") {
      setParagraphQuestion(defaultParagraphQuestion);
      setParagraphDraft(defaultPrompts.paragraph);
    }
    if (nextMode === "random") {
      setRandomTheme(defaultPrompts.random);
    }
    setOutput("");
    setParagraphRefinement(null);
    setGenerationEvents([]);
    setGenerationStages([]);
    setError("");
  }

  function toggleStage(stageId: string) {
    setGenerationStages((current) =>
      current.map((stage) =>
        stage.id === stageId
          ? { ...stage, isExpanded: !stage.isExpanded }
          : stage,
      ),
    );
  }

  async function generate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const activeMode = mode;
    setIsGenerating(true);
    setError("");
    setOutput("");
    setParagraphRefinement(null);
    setGenerationEvents(["Queued generation request."]);
    setGenerationStages([]);

    try {
      const response = await fetch(`${API_BASE_URL}/api/generate/stream`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          mode,
          prompt: requestPrompt,
          settings,
        }),
      });

      if (!response.ok) {
        const data = (await response.json()) as GenerateResponse & {
          detail?: string;
        };
        throw new Error(data.detail ?? "Generation failed");
      }

      if (!response.body) {
        throw new Error("Streaming response was not available.");
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let finalText = "";

      while (true) {
        const { done, value } = await reader.read();

        if (done) {
          break;
        }

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";

        for (const line of lines) {
          if (!line.trim()) {
            continue;
          }

          const streamEvent = JSON.parse(line) as StreamEvent;

          if (streamEvent.type === "error") {
            throw new Error(streamEvent.message);
          }

          if (streamEvent.type === "status") {
            setGenerationEvents((current) => [...current, streamEvent.message]);
          }

          if (streamEvent.type === "stage_start" && streamEvent.stageId) {
            setGenerationEvents((current) => [...current, streamEvent.message]);
            setGenerationStages((current) => [
              ...current.map((stage) => ({
                ...stage,
                status: "complete" as const,
                isExpanded: false,
              })),
              {
                id: streamEvent.stageId ?? crypto.randomUUID(),
                title: streamEvent.title ?? streamEvent.message,
                content: "",
                status: "active",
                isExpanded: true,
              },
            ]);
          }

          if (streamEvent.type === "stage_delta" && streamEvent.stageId) {
            setGenerationStages((current) =>
              current.map((stage) =>
                stage.id === streamEvent.stageId
                  ? { ...stage, content: stage.content + (streamEvent.output ?? "") }
                  : stage,
              ),
            );
          }

          if (streamEvent.type === "stage_end" && streamEvent.stageId) {
            setGenerationEvents((current) => [...current, streamEvent.message]);
            setGenerationStages((current) =>
              current.map((stage) =>
                stage.id === streamEvent.stageId
                  ? { ...stage, status: "complete" }
                  : stage,
              ),
            );
          }

          if (streamEvent.type === "final_delta") {
            finalText += streamEvent.output ?? "";

            if (activeMode !== "paragraph") {
              setOutput((current) => current + (streamEvent.output ?? ""));
            }
          }

          if (streamEvent.type === "final") {
            setGenerationEvents((current) => [...current, streamEvent.message]);
            finalText = finalText || streamEvent.output || "";

            if (activeMode === "paragraph") {
              setParagraphRefinement(parseParagraphRefinement(finalText));
            } else {
              setOutput((current) => current || finalText);
            }
          }
        }
      }
    } catch (caughtError) {
      if (caughtError instanceof TypeError) {
        setError(
          `Unable to reach the GPS backend at ${API_BASE_URL}. Start it with: npm run dev:api`,
        );
        return;
      }

      setError(
        caughtError instanceof Error
          ? caughtError.message
          : "Unable to generate a response.",
      );
    } finally {
      setIsGenerating(false);
    }
  }

  return (
    <main className="ai-studio-shell min-h-screen bg-[#111111] text-[#f4f4f4]">
      <aside className="ai-left-rail">
        <a
          href="/"
          className="mb-8 block font-display text-3xl tracking-[0px] text-white"
        >
          GPS<sup className="text-xs">®</sup>
        </a>

        <p className="mb-3 px-3 text-xs font-medium uppercase tracking-[0.14em] text-white/42">
          Explore
        </p>

        <div className="space-y-2">
          {exploreModes.map((item) => {
            const Icon = item.icon;
            const isActive = item.id === mode;

            return (
              <button
                key={item.id}
                className={`ai-explore-item ${isActive ? "is-active" : ""}`}
                onClick={() => selectMode(item.id)}
                type="button"
              >
                <Icon className="h-5 w-5" aria-hidden="true" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </aside>

      <section className="ai-main-panel">
        <header className="ai-topbar">
          <div>
            <p className="text-sm font-medium text-white/52">Playground</p>
            <h1 className="mt-1 text-2xl font-medium text-white">
              {modeConfig.label}
            </h1>
          </div>
          <div className="hidden items-center gap-2 text-sm text-white/54 sm:flex">
            <Sparkles className="h-4 w-4" aria-hidden="true" />
            LangGraph DeepSeek GP assistant
          </div>
        </header>

        <div className="ai-workspace">
          <section className="ai-card">
            <div className="mb-5 flex items-start justify-between gap-4">
              <div>
                <h2 className="text-xl font-medium text-white">
                  Prompt canvas
                </h2>
                <p className="mt-2 max-w-2xl text-sm leading-6 text-white/56">
                  {modeConfig.body}
                </p>
              </div>
              <modeConfig.icon className="h-6 w-6 text-white/62" />
            </div>

            <form className="flex h-full flex-col gap-4" onSubmit={generate}>
              {mode === "paragraph" ? (
                <div className="paragraph-refine-fields">
                  <label className="paragraph-field-label">
                    <span>GP question</span>
                    <input
                      className="ai-question-input"
                      placeholder="Example: Do morals make the world go dull?"
                      value={paragraphQuestion}
                      onChange={(event) => setParagraphQuestion(event.target.value)}
                    />
                  </label>
                  <label className="paragraph-field-label">
                    <span>Student paragraph</span>
                    <textarea
                      className="ai-prompt-box ai-paragraph-box"
                      placeholder={promptPlaceholders[mode]}
                      value={paragraphDraft}
                      onChange={(event) => setParagraphDraft(event.target.value)}
                    />
                  </label>
                </div>
              ) : mode === "random" ? (
                <div className="random-paragraph-panel">
                  <label className="paragraph-field-label">
                    <span>Theme</span>
                    <select
                      className="ai-question-input"
                      value={randomTheme}
                      onChange={(event) => setRandomTheme(event.target.value)}
                    >
                      {randomThemes.map((theme) => (
                        <option key={theme} value={theme}>
                          {theme}
                        </option>
                      ))}
                    </select>
                  </label>
                  <div className="random-lucky-card">
                    <Sparkles className="h-5 w-5" aria-hidden="true" />
                    <div>
                      <h3>I am feeling lucky</h3>
                      <p>
                        DuckDuckGo will look for current real-world examples on this
                        theme, then DeepSeek will turn them into a GP-ready paragraph.
                      </p>
                    </div>
                  </div>
                </div>
              ) : (
                <textarea
                  className="ai-prompt-box"
                  placeholder={promptPlaceholders[mode]}
                  value={prompt}
                  onChange={(event) => setPrompt(event.target.value)}
                />
              )}

              {error ? (
                <div className="rounded-md border border-red-400/28 bg-red-500/10 px-4 py-3 text-sm leading-6 text-red-100">
                  {error}
                </div>
              ) : null}

              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="ai-settings-pill">
                  <Settings2 className="h-4 w-4" aria-hidden="true" />
                  {settings.tone} · {settings.caseStudyRegion}
                </div>
                <Button
                  className="px-5"
                  disabled={isGenerating || !canGenerate}
                  type="submit"
                >
                  {isGenerating ? (
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <Sparkles className="h-4 w-4" aria-hidden="true" />
                  )}
                  {mode === "random" ? "I am feeling lucky" : "Run"}
                </Button>
              </div>
            </form>
          </section>

          <section className="ai-card">
            <div className="mb-5 flex items-center justify-between">
              <div>
                <h2 className="text-xl font-medium text-white">Response</h2>
                <p className="mt-2 text-sm text-white/50">
                  Generated answer for student adaptation.
                </p>
              </div>
              <BookOpenText className="h-6 w-6 text-white/62" />
            </div>

            <div className="ai-response-box">
              {paragraphRefinement ? (
                <AnnotatedParagraph refinement={paragraphRefinement} />
              ) : output ? (
                <MarkdownEssay content={output} />
              ) : isGenerating || generationEvents.length > 0 ? (
                <div className="generation-stream">
                  <div className="mb-4 flex items-center gap-2 text-sm font-medium text-white/76">
                    {isGenerating ? (
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    ) : (
                      <Sparkles className="h-4 w-4" aria-hidden="true" />
                    )}
                  {isGenerating ? generationLabel : "Generation complete"}
                  </div>
                  {generationStages.length > 0 ? (
                    <div className="stage-stack">
                      {generationStages.map((stage) => {
                        const isOpen = stage.status === "active" || stage.isExpanded;

                        return (
                          <article
                            className={`stage-card ${isOpen ? "is-open" : ""}`}
                            key={stage.id}
                          >
                            <button
                              aria-expanded={isOpen}
                              className="stage-card-header"
                              onClick={() => toggleStage(stage.id)}
                              type="button"
                            >
                              <div>
                                <h3>{stage.title}</h3>
                                <p>
                                  {stage.status === "active"
                                    ? "Streaming intermediate result"
                                    : isOpen
                                      ? "Completed, showing intermediate output"
                                      : "Completed, click to review"}
                                </p>
                              </div>
                              {stage.status === "active" ? (
                                <Loader2
                                  className="h-4 w-4 animate-spin"
                                  aria-hidden="true"
                                />
                              ) : (
                                <span className="stage-card-action">
                                  {isOpen ? "Hide" : "View"}
                                  <ChevronDown
                                    className="stage-card-chevron h-4 w-4"
                                    aria-hidden="true"
                                  />
                                </span>
                              )}
                            </button>
                            {isOpen ? (
                              <div className="stage-card-body">
                                {stage.content ? (
                                  <MarkdownEssay content={stage.content} />
                                ) : (
                                  <p className="text-sm text-white/44">
                                    Waiting for the first tokens...
                                  </p>
                                )}
                              </div>
                            ) : null}
                          </article>
                        );
                      })}
                    </div>
                  ) : (
                    <ol>
                      {generationEvents.map((message, index) => (
                        <li key={`${message}-${index}`}>{message}</li>
                      ))}
                    </ol>
                  )}
                  {isGenerating ? (
                    <p className="mt-5 text-sm leading-6 text-white/44">
                      Intermediate agent outputs appear here before the final
                      supervisor essay streams.
                    </p>
                  ) : null}
                </div>
              ) : (
                <div className="flex h-full min-h-[280px] flex-col items-center justify-center text-center text-white/44">
                  <Library className="mb-4 h-8 w-8" aria-hidden="true" />
                  <p className="max-w-sm text-sm leading-6">
                    Add a GP question, tune the run settings, then generate a
                    draft students can refine and adapt.
                  </p>
                </div>
              )}
            </div>
          </section>
        </div>
      </section>

      <aside className="ai-right-rail">
        <div className="mb-6 flex items-center justify-between">
          <h2 className="text-sm font-medium text-white/68">Run settings</h2>
          <SlidersHorizontal className="h-4 w-4 text-white/48" aria-hidden="true" />
        </div>

        <label className="ai-control">
          <span>Model</span>
          <select
            value={settings.model}
            onChange={(event) => updateSetting("model", event.target.value)}
          >
            <option value="deepseek-v4-flash">deepseek-v4-flash</option>
            <option value="deepseek-chat">deepseek-chat</option>
            <option value="deepseek-reasoner">deepseek-reasoner</option>
          </select>
        </label>

        <label className="ai-control">
          <span>Temperature</span>
          <div className="ai-range-row">
            <input
              max="1.5"
              min="0"
              step="0.1"
              type="range"
              value={settings.temperature}
              onChange={(event) =>
                updateSetting("temperature", Number(event.target.value))
              }
            />
            <strong>{settings.temperature.toFixed(1)}</strong>
          </div>
        </label>

        <label className="ai-control">
          <span>Top P</span>
          <div className="ai-range-row">
            <input
              max="1"
              min="0.1"
              step="0.05"
              type="range"
              value={settings.topP}
              onChange={(event) => updateSetting("topP", Number(event.target.value))}
            />
            <strong>{settings.topP.toFixed(2)}</strong>
          </div>
        </label>

        <label className="ai-control">
          <span>Max output tokens</span>
          <input
            max="10000"
            min="400"
            step="500"
            type="number"
            value={settings.maxTokens}
            onChange={(event) =>
              updateSetting("maxTokens", Number(event.target.value))
            }
          />
        </label>

        <label className="ai-control">
          <span>Essay depth</span>
          <select
            value={settings.essayLength}
            onChange={(event) => updateSetting("essayLength", event.target.value)}
          >
            <option>Concise</option>
            <option>Balanced</option>
            <option>Detailed</option>
          </select>
        </label>

        <label className="ai-control">
          <span>Tone</span>
          <select
            value={settings.tone}
            onChange={(event) => updateSetting("tone", event.target.value)}
          >
            <option>Nuanced GP</option>
            <option>Exam-ready</option>
            <option>Critical and mature</option>
          </select>
        </label>

        <label className="ai-control">
          <span>Case studies</span>
          <select
            value={settings.caseStudyRegion}
            onChange={(event) =>
              updateSetting("caseStudyRegion", event.target.value)
            }
          >
            <option>Singapore + Global</option>
            <option>Singapore-focused</option>
            <option>Global examples</option>
          </select>
        </label>
      </aside>
    </main>
  );
}

function App() {
  const [path, setPath] = useState(window.location.pathname);

  useEffect(() => {
    document.title = "GPS - GP Skill";
    const updatePath = () => setPath(window.location.pathname);

    window.addEventListener("popstate", updatePath);
    return () => window.removeEventListener("popstate", updatePath);
  }, []);

  if (path === "/studio") {
    return <StudioPage />;
  }

  if (path === "/architecture") {
    return <ArchitecturePage />;
  }

  return <LandingPage />;
}

export default App;
