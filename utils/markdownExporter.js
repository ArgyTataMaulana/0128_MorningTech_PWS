function escapeMdText(text) {
  return String(text || "").replace(/\r?\n/g, " ").trim();
}

function exportCollectionToMarkdown(collection) {
  const plain = typeof collection.toJSON === "function" ? collection.toJSON() : collection;
  const lines = [
    `# ${escapeMdText(plain.name || "MorningTech Collection")}`,
    ""
  ];

  if (plain.description) {
    lines.push(`> ${escapeMdText(plain.description)}`, "");
  }

  lines.push(`_Diekspor dari MorningTech pada ${new Date().toISOString()}_`, "");

  const bookmarks = Array.isArray(plain.bookmarks) ? plain.bookmarks : [];
  if (bookmarks.length === 0) {
    lines.push("Belum ada artikel tersimpan dalam koleksi ini.");
    return lines.join("\n");
  }

  bookmarks.forEach((bm, idx) => {
    const art = bm.article || {};
    const title = escapeMdText(art.title || `Artikel #${idx + 1}`);
    const url = art.url || "#";
    const sourceName = art.source && art.source.name ? art.source.name : "Sumber IT";
    lines.push(`## ${idx + 1}. [${title}](${url})`);
    lines.push(`- **Sumber**: ${escapeMdText(sourceName)}`);
    lines.push(`- **Status Baca**: ${bm.is_read ? "Sudah dibaca" : "Belum dibaca"}`);
    if (bm.note) {
      lines.push(`- **Catatan**: ${escapeMdText(bm.note)}`);
    }
    if (art.summary) {
      lines.push(`- **Ringkasan**: ${escapeMdText(art.summary).slice(0, 320)}`);
    }
    lines.push("");
  });

  return lines.join("\n");
}

function exportAnalysesToMarkdown(analyses = []) {
  const lines = [
    "# MorningTech — Ringkasan Analisis Groq AI",
    "",
    `_Diekspor pada ${new Date().toISOString()} (${analyses.length} analisis)_`,
    ""
  ];

  if (analyses.length === 0) {
    lines.push("Belum ada hasil analisis untuk diekspor.");
    return lines.join("\n");
  }

  analyses.forEach((item, idx) => {
    const plain = typeof item.toJSON === "function" ? item.toJSON() : item;
    const art = plain.article || {};
    const title = escapeMdText(art.title || `Artikel #${plain.article_id}`);
    const url = art.url || "#";

    lines.push(`## ${idx + 1}. [${title}](${url})`);
    lines.push(
      `- **Sentimen**: \`${plain.sentiment || "neutral"}\` | **Dampak**: \`${plain.impact_level || "medium"}\` | **Model**: \`${plain.model_used || "groq"}\``
    );
    if (plain.summary_id) {
      lines.push("", escapeMdText(plain.summary_id));
    }

    if (Array.isArray(plain.key_points) && plain.key_points.length > 0) {
      lines.push("", "**Poin Penting:**");
      plain.key_points.forEach((pt) => {
        lines.push(`- ${escapeMdText(pt)}`);
      });
    }

    if (plain.user_note) {
      lines.push("", `> Catatan pribadi: ${escapeMdText(plain.user_note)}`);
    }

    lines.push("");
  });

  return lines.join("\n");
}

module.exports = {
  exportCollectionToMarkdown,
  exportAnalysesToMarkdown
};
