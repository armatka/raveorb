import { getDefaultSubmissionStore } from "../../db/submissions.js";
import { createSubmittedProvider } from "../../../../shared/src/providers/submitted/index.js";

export { createSubmittedProvider } from "../../../../shared/src/providers/submitted/index.js";

export const submittedProvider = createSubmittedProvider({
  create: (input) => getDefaultSubmissionStore().create(input),
  get: (id) => getDefaultSubmissionStore().get(id),
  list: (status) => getDefaultSubmissionStore().list(status),
  approve: (id) => getDefaultSubmissionStore().approve(id),
  reject: (id, reason) => getDefaultSubmissionStore().reject(id, reason),
  updateEvent: (id, change) => getDefaultSubmissionStore().updateEvent(id, change),
  remove: (id) => getDefaultSubmissionStore().remove(id),
});
