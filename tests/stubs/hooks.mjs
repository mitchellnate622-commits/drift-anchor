// Node loader hook (tests only): game/hero.js and game/enemies.js get stub models, shaders, worm and three.js.
const stub = (f) => ({ url: new URL(f, import.meta.url).href, shortCircuit: true });
export async function resolve(spec, ctx, next) {
  const from = ctx.parentURL ?? "";
  if (spec === "../world/models.js" && (from.endsWith("/src/game/hero.js") || from.endsWith("/src/game/enemies.js"))) return stub("./models.js");
  if (from.endsWith("/src/game/enemies.js") && (spec === "../render/actorShader.js" || spec === "./worm.js")) return stub("./models.js");
  if (spec === "three" && from.endsWith("/src/game/enemies.js")) return stub("./three.js");
  return next(spec, ctx);
}
