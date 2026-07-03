"use client";

import { useState } from "react";
import { getDashboard, getLesson } from "@/features/lessons/actions";
import { submitExercise } from "@/features/exercises/actions";
import { createFlashcard, getDueFlashcards, reviewFlashcard } from "@/features/flashcards/actions";
import { createSpeakingAttempt, gradeSpeaking, uploadRecording } from "@/features/speaking/actions";
import { gradeWriting } from "@/features/writing/actions";
import { askTutor } from "@/features/tutor/actions";
import { getMistakes, practiceMistake } from "@/features/mistakes/actions";
import { getProgress, logEvent } from "@/features/progress/actions";
import { runPlacement } from "@/features/placement/actions";

const boxStyle: React.CSSProperties = {
  marginBottom: 16,
  paddingBottom: 16,
  borderBottom: "1px solid #ccc",
};
const preStyle: React.CSSProperties = {
  whiteSpace: "pre-wrap",
  background: "#f5f5f5",
  padding: 8,
  marginTop: 8,
  maxHeight: 240,
  overflow: "auto",
};
const inputStyle: React.CSSProperties = { marginRight: 8, fontFamily: "monospace" };

function ActionRunner({ label, run }: { label: string; run: () => Promise<unknown> }) {
  const [output, setOutput] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleClick() {
    setLoading(true);
    try {
      const result = await run();
      setOutput(JSON.stringify(result, null, 2));
    } catch (error) {
      setOutput(String(error));
    } finally {
      setLoading(false);
    }
  }

  return (
    <div style={boxStyle}>
      <button onClick={handleClick} disabled={loading}>
        {loading ? "Running..." : label}
      </button>
      {output && <pre style={preStyle}>{output}</pre>}
    </div>
  );
}

/** No design system on purpose — this page exists only to exercise every server action end-to-end. See README. */
export default function DevPage() {
  const [lessonId, setLessonId] = useState("l1-d1");
  const [exerciseId, setExerciseId] = useState("l1-d1:e4");
  const [flashcardId, setFlashcardId] = useState("");
  const [attemptId, setAttemptId] = useState("");
  const [submissionId, setSubmissionId] = useState("");
  const [mistakeId, setMistakeId] = useState("");
  const [uploadOutput, setUploadOutput] = useState("");

  return (
    <main style={{ fontFamily: "monospace", padding: 24, maxWidth: 900, margin: "0 auto" }}>
      <h1>/dev — server action smoke tests</h1>
      <p>No design system here on purpose. Fill an id field, then click the matching action.</p>

      <h2>Lessons</h2>
      <ActionRunner label="getDashboard()" run={() => getDashboard()} />
      <div style={boxStyle}>
        <input
          style={inputStyle}
          value={lessonId}
          onChange={(e) => setLessonId(e.target.value)}
          placeholder="lesson id"
        />
        <ActionRunner label="getLesson(id)" run={() => getLesson(lessonId)} />
      </div>

      <h2>Exercises</h2>
      <div style={boxStyle}>
        <input
          style={inputStyle}
          value={exerciseId}
          onChange={(e) => setExerciseId(e.target.value)}
          placeholder="exercise id (e.g. l1-d1:e4)"
        />
        <ActionRunner
          label="submitExercise(id, mcq option #0)"
          run={() => submitExercise(exerciseId, { type: "mcq", selectedIndex: 0 })}
        />
      </div>

      <h2>Flashcards</h2>
      <ActionRunner label="getDueFlashcards()" run={() => getDueFlashcards()} />
      <ActionRunner
        label="createFlashcard(manual)"
        run={() => createFlashcard({ front: "test word", back: "nghĩa test", source: "manual" })}
      />
      <div style={boxStyle}>
        <input
          style={inputStyle}
          value={flashcardId}
          onChange={(e) => setFlashcardId(e.target.value)}
          placeholder="flashcard id"
        />
        <ActionRunner
          label="reviewFlashcard(id, 'good')"
          run={() => reviewFlashcard(flashcardId, "good")}
        />
      </div>

      <h2>Speaking</h2>
      <ActionRunner
        label="createSpeakingAttempt(prompt)"
        run={() => createSpeakingAttempt({ promptText: "Describe your hometown." })}
      />
      <div style={boxStyle}>
        <label>
          Upload a recording:{" "}
          <input
            type="file"
            accept="audio/*"
            onChange={async (e) => {
              const file = e.target.files?.[0];
              if (!file) return;
              const result = await uploadRecording(file);
              setUploadOutput(JSON.stringify(result, null, 2));
            }}
          />
        </label>
        {uploadOutput && <pre style={preStyle}>{uploadOutput}</pre>}
      </div>
      <div style={boxStyle}>
        <input
          style={inputStyle}
          value={attemptId}
          onChange={(e) => setAttemptId(e.target.value)}
          placeholder="attempt id"
        />
        <ActionRunner
          label="gradeSpeaking(id, transcript, part 1)"
          run={() => gradeSpeaking(attemptId, "I live in a small city near the sea.", 1)}
        />
      </div>

      <h2>Writing</h2>
      <div style={boxStyle}>
        <input
          style={inputStyle}
          value={submissionId}
          onChange={(e) => setSubmissionId(e.target.value)}
          placeholder="submission id"
        />
        <ActionRunner label="gradeWriting(id)" run={() => gradeWriting(submissionId)} />
      </div>

      <h2>Tutor</h2>
      <ActionRunner
        label="askTutor(mode: fix)"
        run={() =>
          askTutor({
            context: "lesson l1-d1",
            question: "I is a student.",
            mode: "fix",
            level: "A1",
          })
        }
      />

      <h2>Mistakes</h2>
      <ActionRunner label="getMistakes()" run={() => getMistakes()} />
      <div style={boxStyle}>
        <input
          style={inputStyle}
          value={mistakeId}
          onChange={(e) => setMistakeId(e.target.value)}
          placeholder="mistake id"
        />
        <ActionRunner
          label="practiceMistake(id, true)"
          run={() => practiceMistake(mistakeId, true)}
        />
      </div>

      <h2>Progress</h2>
      <ActionRunner label="getProgress('30d')" run={() => getProgress("30d")} />
      <ActionRunner label="logEvent('lesson_done', 1)" run={() => logEvent("lesson_done", 1)} />

      <h2>Placement</h2>
      <ActionRunner
        label="runPlacement(sample answers)"
        run={() =>
          runPlacement({
            vocab: [{ questionId: "v1", correct: true }],
            grammar: [{ questionId: "g1", correct: false }],
            listening: [{ questionId: "l1", correct: true }],
          })
        }
      />
    </main>
  );
}
