// Module boundaries: app -> features -> entities -> shared (see "Architecture" in README.md).
//
// Every restriction is a { regex, message } tested against the import path. The same list feeds two rules:
// `no-restricted-imports` for static imports and re-exports, `no-restricted-syntax` for import().
// In flat config a later block replaces an earlier block's options for the same rule, so each block below
// lists everything that applies to its files instead of adding to the previous one.

const app = { regex: "^@/app(/|$)", message: "Only app/ may use app/. Pass what you need as props instead." };
const mocks = { regex: "^@/mocks(/|$)", message: "The dev mock is loaded by app/providers.tsx only." };
const features = {
  regex: "^@/features(/|$)",
  message: "Features are composed in app/. Move shared domain code to entities/, or use a relative import inside a feature.",
};
const entities = {
  regex: "^@/entities(/|$)",
  message: "Not allowed from here: shared/ knows no domain, and entities don't import each other.",
};
const entitiesButUser = {
  regex: "^@/entities(?!/user$)(/|$)",
  message: "entities/session may only import the User type from entities/user.",
};
const userValues = {
  regex: "^@/entities/user$",
  message: "entities/session may only import types from entities/user.",
  allowTypeImports: true,
};

/** Apply to every file, whatever its layer. */
const everywhere = [
  {
    regex: "^@/(entities|features)/[^/]+/.",
    message: "Import a feature or entity through its index.ts, not from its internals.",
  },
  { regex: "^@/shared/api/.", message: "Import from @/shared/api, not from its internals." },
  {
    regex: "^(\\.{1,2}/)+(app|features|entities|shared|mocks)(/|$)",
    message: "Use the @/ alias to import from another layer.",
  },
  { regex: "[^./][^/]*/\\.\\.(/|$)", message: "Don't use .. in the middle of an import path." },
];

/** Libraries that must stay out of the initial bundles: types are fine, code only through import(). */
const lazyOnly = {
  regex: "^(pdfjs-dist|signature_pad)(/|$)",
  message: "Load this with import() so it stays out of the initial bundle.",
  allowTypeImports: true,
};

/** Block relative paths that leave a slice, for files `depth` folders below its root. */
const staysInSlice = (depth) => [
  {
    regex: `^(\\./)?(\\.\\./){${depth}}\\.\\.(/|$)`,
    message: "This path leaves the module. Use the other module's public API, if this layer may import it.",
  },
  {
    regex: `^(\\./)?${depth ? `(\\.\\./){${depth - 1}}\\.\\.` : "\\."}(/|/index)?$`,
    message: "Inside a module, import the file itself rather than its own index.ts.",
  },
];

// `/` can't appear in an esquery regex literal, so it is written as an escape.
const dynamic = ({ regex, message }) => ({
  selector: `:matches(ImportExpression, TSImportType)[source.value=/${regex.replaceAll("/", "\\u002F")}/]`,
  message,
});

function restrict(files, patterns, { staticOnly = [] } = {}) {
  return {
    files,
    rules: {
      "@typescript-eslint/no-restricted-imports": [
        "error",
        { patterns: [...everywhere, ...patterns, ...staticOnly, lazyOnly] },
      ],
      "no-restricted-syntax": ["error", ...[...everywhere, ...patterns].map(dynamic)],
    },
  };
}

/** `root` is the glob of the slice folders. One block per depth: the relative paths that leave a slice differ. */
const slices = (root, patterns) => [
  restrict([`${root}/*`], [...patterns, ...staysInSlice(0)]),
  restrict([`${root}/*/*`], [...patterns, ...staysInSlice(1)]),
  restrict([`${root}/*/*/**`], [...patterns, ...staysInSlice(2)]),
];

const boundaries = [
  // Anything outside the known layers gets the strictest rules, so a new top-level folder is no loophole.
  restrict(["src/**"], [app, mocks, features, entities]),
  ...slices("src/shared/*", [app, mocks, features, entities]),
  ...slices("src/entities/*", [app, mocks, features, entities]),
  // The one exception between entities: a session has a user.
  ...slices("src/entities/session", [app, mocks, features, entitiesButUser, userValues]),
  ...slices("src/features/*", [app, mocks, features]),
  restrict(["src/mocks/**"], [app, mocks]),
  // A static import of the mock would put it in the production build.
  restrict(["src/app/**"], [app], { staticOnly: [mocks] }),
];

export default boundaries;
