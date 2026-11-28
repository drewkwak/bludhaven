import { Data } from "effect";

export class SourceError extends Data.TaggedError("SourceError")<{
  readonly message: string;
  readonly status?: number;
  readonly retryable: boolean;
}> {}

export class StoreError extends Data.TaggedError("StoreError")<{
  readonly message: string;
}> {}

export class DuckError extends Data.TaggedError("DuckError")<{
  readonly message: string;
  readonly sql?: string;
}> {}

export class PipelineError extends Data.TaggedError("PipelineError")<{
  readonly message: string;
}> {}
