export default {
  layout: "evento.njk",
  tags: ["eventi"],
  eleventyComputed: {
    permalink: (d) => (d.nascosto === true ? false : `/eventi/${d.page.fileSlug}/`),
    eleventyExcludeFromCollections: (d) => d.nascosto === true,
  },
};
