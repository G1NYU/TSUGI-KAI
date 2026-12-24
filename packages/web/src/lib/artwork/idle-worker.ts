/** A cheap blob URL should not wait behind image decoding, including released slow work. */
export function idleArtworkWorker<T extends { busy: number; slow: number }>(
  slots: readonly T[],
  washing: boolean
): T | undefined {
  // Wash jobs always run in the first worker and do not increment its busy count.
  return slots.find((slot, index) =>
    slot.busy === 0 && slot.slow === 0 && !(index === 0 && washing)
  );
}
