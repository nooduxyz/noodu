/** The amount typed on the home page, handed in memory to the page it was typed for, and to no other. */
export const draft = { amount: "", page: "" };
export const takeDraft = (page: string) => {
  const a = draft.page === page ? draft.amount : "";
  draft.amount = draft.page = "";
  return a;
};
