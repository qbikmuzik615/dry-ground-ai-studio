export type GoogleFormQuestionKind = 'short_text' | 'paragraph' | 'multiple_choice' | 'checkboxes';

export interface GoogleFormQuestionDraft {
  title: string;
  kind: GoogleFormQuestionKind;
  required?: boolean;
  options?: string[];
}

export interface ParsedFormQuestion {
  itemId: string;
  questionId: string;
  title: string;
  description?: string;
  kindLabel: string;
  required: boolean;
  options: string[];
}

export interface ParsedFormResponseAnswer {
  questionId: string;
  questionTitle: string;
  values: string[];
}

export interface ParsedFormResponse {
  responseId: string;
  createTime?: string;
  lastSubmittedTime?: string;
  respondentEmail?: string;
  answers: ParsedFormResponseAnswer[];
}

/**
 * Extracts a clean Google Form ID from either a raw ID or a full Google Forms URL
 * (e.g., https://docs.google.com/forms/d/1AbCdEf.../edit).
 */
export function extractGoogleFormId(rawInput: string): string {
  const trimmed = rawInput.trim();
  if (!trimmed) return '';
  const match = trimmed.match(/\/forms\/d\/(?:e\/)?([a-zA-Z0-9_-]+)/);
  if (match && match[1]) {
    return match[1];
  }
  return trimmed.replace(/[^a-zA-Z0-9_-]/g, '');
}

/**
 * Parses Google Forms API v1 `items` into clean UI-ready question summaries.
 */
export function parseGoogleFormQuestions(rawItems: unknown): ParsedFormQuestion[] {
  if (!Array.isArray(rawItems)) return [];
  const parsed: ParsedFormQuestion[] = [];

  for (const item of rawItems) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, any>;
    const q = rec.questionItem?.question;
    if (!q || typeof q !== 'object') continue;

    let kindLabel = 'Question';
    let options: string[] = [];

    if (q.textQuestion) {
      kindLabel = q.textQuestion.paragraph ? 'Paragraph' : 'Short Answer';
    } else if (q.choiceQuestion) {
      const choiceType = String(q.choiceQuestion.type || 'RADIO').toUpperCase();
      kindLabel =
        choiceType === 'CHECKBOX'
          ? 'Checkboxes'
          : choiceType === 'DROP_DOWN'
          ? 'Dropdown'
          : 'Multiple Choice';
      if (Array.isArray(q.choiceQuestion.options)) {
        options = q.choiceQuestion.options
          .map((opt: any) => (typeof opt?.value === 'string' ? opt.value : ''))
          .filter(Boolean);
      }
    } else if (q.scaleQuestion) {
      kindLabel = `Linear Scale (${q.scaleQuestion.low ?? 1}–${q.scaleQuestion.high ?? 5})`;
    } else if (q.dateQuestion) {
      kindLabel = 'Date';
    } else if (q.timeQuestion) {
      kindLabel = 'Time';
    }

    parsed.push({
      itemId: String(rec.itemId || ''),
      questionId: String(q.questionId || rec.itemId || ''),
      title: String(rec.title || 'Untitled Question'),
      description: typeof rec.description === 'string' ? rec.description : undefined,
      kindLabel,
      required: Boolean(q.required),
      options,
    });
  }

  return parsed;
}

/**
 * Parses Google Forms API v1 `responses` and maps questionIds to readable titles.
 */
export function parseGoogleFormResponses(
  rawResponses: unknown,
  questions: ParsedFormQuestion[]
): ParsedFormResponse[] {
  if (!Array.isArray(rawResponses)) return [];
  const titleByQuestionId = new Map<string, string>();
  for (const q of questions) {
    if (q.questionId) {
      titleByQuestionId.set(q.questionId, q.title);
    }
  }

  return rawResponses
    .filter((r): r is Record<string, any> => Boolean(r && typeof r === 'object'))
    .map((r) => {
      const answersObj = (r.answers && typeof r.answers === 'object' ? r.answers : {}) as Record<
        string,
        any
      >;
      const answers: ParsedFormResponseAnswer[] = Object.entries(answersObj).map(
        ([questionId, ans]) => {
          const textVals: string[] = Array.isArray(ans?.textAnswers?.answers)
            ? ans.textAnswers.answers
                .map((entry: any) => (typeof entry?.value === 'string' ? entry.value : ''))
                .filter(Boolean)
            : [];
          const fileVals: string[] = Array.isArray(ans?.fileUploadAnswers?.answers)
            ? ans.fileUploadAnswers.answers
                .map((entry: any) =>
                  typeof entry?.fileName === 'string' ? `File: ${entry.fileName}` : ''
                )
                .filter(Boolean)
            : [];

          return {
            questionId,
            questionTitle: titleByQuestionId.get(questionId) || `Question (${questionId})`,
            values: [...textVals, ...fileVals],
          };
        }
      );

      return {
        responseId: String(r.responseId || ''),
        createTime: typeof r.createTime === 'string' ? r.createTime : undefined,
        lastSubmittedTime:
          typeof r.lastSubmittedTime === 'string' ? r.lastSubmittedTime : undefined,
        respondentEmail: typeof r.respondentEmail === 'string' ? r.respondentEmail : undefined,
        answers,
      };
    });
}

/**
 * Builds a single Google Forms API v1 `createItem` request for a question draft.
 */
export function buildCreateQuestionItemRequest(
  draft: GoogleFormQuestionDraft,
  index: number
): Record<string, unknown> {
  const cleanTitle = draft.title.trim() || 'Untitled Question';
  let questionBody: Record<string, unknown>;

  if (draft.kind === 'multiple_choice' || draft.kind === 'checkboxes') {
    const cleanedOptions = (draft.options || [])
      .map((o) => o.trim())
      .filter(Boolean);
    const finalOptions = cleanedOptions.length > 0 ? cleanedOptions : ['Yes', 'No'];
    questionBody = {
      required: Boolean(draft.required),
      choiceQuestion: {
        type: draft.kind === 'checkboxes' ? 'CHECKBOX' : 'RADIO',
        options: finalOptions.map((value) => ({ value })),
      },
    };
  } else {
    questionBody = {
      required: Boolean(draft.required),
      textQuestion: {
        paragraph: draft.kind === 'paragraph',
      },
    };
  }

  return {
    createItem: {
      item: {
        title: cleanTitle,
        questionItem: {
          question: questionBody,
        },
      },
      location: { index: Math.max(0, index) },
    },
  };
}

/**
 * Builds Google Forms API v1 `batchUpdate` requests for description + initial questions.
 */
export function buildFormSetupBatchRequests(
  description: string | undefined,
  questions: GoogleFormQuestionDraft[]
): Record<string, unknown>[] {
  const requests: Record<string, unknown>[] = [];
  const trimmedDesc = (description || '').trim();
  if (trimmedDesc) {
    requests.push({
      updateFormInfo: {
        info: {
          description: trimmedDesc,
        },
        updateMask: 'description',
      },
    });
  }

  questions.forEach((q, idx) => {
    if (q.title.trim()) {
      requests.push(buildCreateQuestionItemRequest(q, idx));
    }
  });

  return requests;
}
