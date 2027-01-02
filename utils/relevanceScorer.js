function scoreArticleForUser(article, interests = []) {
  const normalizedInterests = Array.isArray(interests)
    ? interests
        .map((item) => (typeof item === "string" ? item.trim().toLowerCase() : ""))
        .filter(Boolean)
    : [];

  let score = 0;
  const matchedInterests = [];

  const tags = Array.isArray(article && article.tags)
    ? article.tags.map((t) => String(t).toLowerCase())
    : [];
  const titleLower = String((article && article.title) || "").toLowerCase();
  const summaryLower = String((article && article.summary) || "").toLowerCase();

  for (const interest of normalizedInterests) {
    let matched = false;

    if (tags.some((tag) => tag === interest || tag.includes(interest))) {
      score += 3;
      matched = true;
    }
    if (titleLower.includes(interest)) {
      score += 2;
      matched = true;
    }
    if (summaryLower.includes(interest)) {
      score += 1;
      matched = true;
    }

    if (matched) {
      matchedInterests.push(interest);
    }
  }

  if (article && article.published_at) {
    const ageHours = (Date.now() - new Date(article.published_at).getTime()) / (1000 * 60 * 60);
    if (Number.isFinite(ageHours) && ageHours >= 0) {
      if (ageHours <= 24) {
        score += 2;
      } else if (ageHours <= 72) {
        score += 1;
      }
    }
  }

  return {
    score,
    matchedInterests
  };
}

module.exports = {
  scoreArticleForUser
};
