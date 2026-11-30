const editableCopy = [
  { elementId: "about-copy", file: "about.txt" },
  { elementId: "project-copy", file: "project.txt" }
];

for (const item of editableCopy) {
  const element = document.getElementById(item.elementId);

  if (!element) {
    console.error(`Missing portfolio copy element: #${item.elementId}`);
    continue;
  }

  fetch(item.file)
    .then((response) => {
      if (!response.ok) {
        throw new Error(`Could not load ${item.file}: HTTP ${response.status}`);
      }

      return response.text();
    })
    .then((text) => {
      element.textContent = text.trim();
    })
    .catch((error) => {
      console.error(`Could not load portfolio text from ${item.file}.`, error);
    });
}
