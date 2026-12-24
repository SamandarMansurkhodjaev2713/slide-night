/** One lost packet should not cost anybody the evening: whatever does not arrive is asked for once more. */
export async function bring(url: string): Promise<Response> {
  const ask = async (): Promise<Response> => {
    const answer = await fetch(url);
    if (!answer.ok) throw new Error(`${url} ${answer.status}`);
    return answer;
  };
  try {
    return await ask();
  } catch {
    await new Promise((ok) => setTimeout(ok, 500));
    return ask();
  }
}
