// Node loader hook: game/hero.js gets the stub models (tests only).
export async function resolve(spec, ctx, next) {
  if (spec === "../world/models.js" && ctx.parentURL?.endsWith("/src/game/hero.js")) return { url: new URL("./models.js", import.meta.url).href, shortCircuit: true };
  return next(spec, ctx);
}
