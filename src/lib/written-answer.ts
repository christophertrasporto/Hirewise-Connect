/** A written answer in the starter course counts once it has this many characters, ignoring the space around it. */
export const WRITTEN_ANSWER_MIN_CHARS = 10;

export const isWrittenAnswerComplete = (text: string) => text.trim().length >= WRITTEN_ANSWER_MIN_CHARS;
