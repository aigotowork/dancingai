/** @aiPurpose Select one mutable review or an explicit ordered batch for a fixed submission. */
/** @aiPurpose Preserve authored member order, duplicates and missing slots. @aiUsage A review supplies its members at observation time; addresses selects exactly the supplied batch. Neither selection changes a current record. */
export type CurrentReviewSelection = {kind: 'review'; address: string} | {kind: 'addresses'; addresses: string[]};
