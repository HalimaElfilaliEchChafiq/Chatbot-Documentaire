const NEW_QUESTION = 'orgrag:new-question';

/** Asks an open conversation page to start again, also when its address does not change. */
export const requestNewQuestion = () => window.dispatchEvent(new Event(NEW_QUESTION));

export function onNewQuestion(listener: () => void): () => void {
  window.addEventListener(NEW_QUESTION, listener);
  return () => window.removeEventListener(NEW_QUESTION, listener);
}
