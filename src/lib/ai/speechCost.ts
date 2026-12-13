/** WAV byte rate is read from the standard PCM fmt header. Prefer metered token counts. */
export function speechCost(
  model: string,
  wav: Buffer,
  text: string,
  usage?: { total_input_tokens?: number; total_output_tokens?: number },
  now = Date.now(),
) {
  const standard = now >= Date.UTC(2027, 0, 1);
  const input = usage?.total_input_tokens ?? Math.ceil(text.length / 3);
  const rate =
    wav.length > 44 && wav.toString("ascii", 12, 16) === "fmt "
      ? wav.readUInt32LE(28)
      : 0;
  const output =
    usage?.total_output_tokens ??
    (rate > 0 ? Math.ceil(((wav.length - 44) * 25) / rate) : 0);
  const price =
    model === "gemini-3.8-flash-lite-tts"
      ? 6
      : model === "gemini-3.8-flash-tts"
        ? 9
        : 0;
  if (!price || output <= 0 || !Number.isFinite(input + output))
    return {
      promptTokens: 0,
      completionTokens: 0,
      costEstimate: 0,
      costStatus: "usage_unreported" as const,
    };
  return {
    promptTokens: input,
    completionTokens: output,
    costEstimate: ((input * 0.5 + output * price) * (standard ? 2 : 1)) / 1e6,
    costStatus: "estimated" as const,
  };
}
