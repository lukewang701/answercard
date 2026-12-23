export const DEFAULT_MAPPINGS = ['F=AB', 'G=AC', 'H=AD', 'I=AE', 'J=BC'] as const;
export const OPTION_LETTERS = ['A', 'B', 'C', 'D', 'E'] as const;

export interface QuestionDef {
  number: number;
  correctAnswers: string[];
  points: number | '';
}

const DIGIT_TO_OPTION: Record<string, string> = {
  '1': 'A',
  '2': 'B',
  '3': 'C',
  '4': 'D',
  '5': 'E',
};

export function parseFastInputValue(
  rawValue: string,
  expectedTokens: number
): { mappedValue: string; validTokens: string[] } {
  const cleanValue = rawValue
    .toUpperCase()
    .replace(/[^A-E1-5 \/]/g, '')
    .replace(/^\s+/, '');

  let mappedValue = '';
  for (let i = 0; i < cleanValue.length; i++) {
    const ch = cleanValue[i];
    mappedValue += DIGIT_TO_OPTION[ch] || ch;
  }

  let validTokens = mappedValue.split(' ').filter(Boolean);
  if (validTokens.length > expectedTokens) {
    validTokens = validTokens.slice(0, expectedTokens);
    mappedValue = validTokens.join(' ') + ' ';
  }

  return { mappedValue, validTokens };
}

export function parseTokenToAnswers(token: string): string[] {
  if (!token) return [];
  if (token.includes('/')) {
    const parts = token.split('/').filter(Boolean);
    const formattedParts = parts.map((part) =>
      Array.from(new Set(part.split(''))).sort().join('')
    );
    return [Array.from(new Set(formattedParts)).join('/')];
  }
  return Array.from(new Set(token.split(''))).sort();
}

export function buildGroupFastInput(questions: QuestionDef[], groupIndex: number): string {
  const groupTokens: string[] = [];
  for (let i = 0; i < 5; i++) {
    const checkIdx = groupIndex * 5 + i;
    if (checkIdx < questions.length) {
      const ans = questions[checkIdx].correctAnswers;
      groupTokens.push(ans && ans.length > 0 ? ans.join('') : '');
    }
  }
  while (groupTokens.length > 0 && groupTokens[groupTokens.length - 1] === '') {
    groupTokens.pop();
  }
  return groupTokens.join(' ');
}

export function buildAllFastInputs(questions: QuestionDef[], totalQuestions: number): string[] {
  const numGroups = Math.ceil(totalQuestions / 5);
  const result: string[] = [];
  for (let i = 0; i < numGroups; i++) {
    const groupTokens: string[] = [];
    for (let j = 0; j < 5; j++) {
      const qIndex = i * 5 + j;
      if (qIndex < totalQuestions && qIndex < questions.length) {
        const ans = questions[qIndex]?.correctAnswers;
        groupTokens.push(ans && ans.length > 0 ? ans.join('') : '');
      }
    }
    while (groupTokens.length > 0 && groupTokens[groupTokens.length - 1] === '') {
      groupTokens.pop();
    }
    result.push(groupTokens.join(' '));
  }
  return result;
}

export function applyScanResultToQuestions(
  prev: QuestionDef[],
  scanAnswers: Array<{ number: number; selectedAnswers: string[] }>
): QuestionDef[] {
  const scanMap = new Map<number, string[]>();
  for (let i = 0; i < scanAnswers.length; i++) {
    const ans = scanAnswers[i];
    scanMap.set(ans.number - 1, ans.selectedAnswers);
  }
  return prev.map((q, idx) => {
    const matched = scanMap.get(idx);
    return matched ? { ...q, correctAnswers: [...matched] } : q;
  });
}
