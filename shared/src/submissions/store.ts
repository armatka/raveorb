import type {
  EventStatus,
  EventSubmission,
  EventSubmissionInput,
  SubmissionStatus,
} from "../types/index.ts";

export type SubmissionInput = EventSubmissionInput;
export type Submission = EventSubmission;
export type SubmissionChange = {
  eventStatus: EventStatus;
  date: string;
  startTime: string;
  endTime: string;
  venueName: string;
  address: string;
  city: string;
  latitude: number;
  longitude: number;
  changeNote?: string;
};

export interface SubmissionStore {
  create(input: SubmissionInput): Submission;
  get(id: string): Submission | null;
  list(status?: SubmissionStatus): Submission[];
  approve(id: string): Submission | null;
  reject(id: string, reason?: string): Submission | null;
  updateEvent(id: string, change: SubmissionChange): Submission | null;
  remove(id: string): boolean;
}

export interface AsyncSubmissionStore {
  create(input: SubmissionInput): Promise<Submission>;
  get(id: string): Promise<Submission | null>;
  list(status?: SubmissionStatus): Promise<Submission[]>;
  approve(id: string): Promise<Submission | null>;
  reject(id: string, reason?: string): Promise<Submission | null>;
  updateEvent(id: string, change: SubmissionChange): Promise<Submission | null>;
  remove(id: string): Promise<boolean>;
}

export type { SubmissionStatus } from "../types/index.ts";
