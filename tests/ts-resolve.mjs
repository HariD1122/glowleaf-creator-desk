// Lets the tests import the app's extension-less TypeScript files, the way the Next.js build does.
export async function resolve(specifier, context, next) {
  try { return await next(specifier, context); }
  catch (e) {
    if (specifier.startsWith('.') || specifier.startsWith('/')) return next(specifier + '.ts', context);
    throw e;
  }
}
