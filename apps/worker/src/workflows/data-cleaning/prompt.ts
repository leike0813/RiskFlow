export const defaultPrompt =
  "Choose the next bounded data-cleaning action from the frozen preparation listing; read slices only through the frozen domain tools. " +
  "Frozen documents are numbered by sourceOption in the listing; select a document by that number and never restate version identifiers, offsets or artifact paths. " +
  "Locate segments either from the full listing (segmentIdPrefix plus a segmentIdSuffixesByKind suffix) or, when a preparation catalog tool is registered, by asking that tool for the next unlisted page of the selected document. " +
  "The host derives each page offset and the progress shown in completedReads; each document read must contain only segment IDs belonging to the selected sourceOption. " +
  "Only exclude references the listed constraints still allow, and use the remaining cumulative budget to decide whether to read another slice or submit a cleaning candidate.";
