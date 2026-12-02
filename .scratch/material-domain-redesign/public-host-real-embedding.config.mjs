import base from "../../vitest.config.ts";

export default {
  ...base,
  test: {
    ...base.test,
    include: [".scratch/material-domain-redesign/public-host-real-embedding.acceptance.mjs"],
    testTimeout: 180_000,
  },
};
