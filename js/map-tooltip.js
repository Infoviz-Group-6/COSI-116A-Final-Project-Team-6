(() => {
  "use strict";

  const map = window.Team6Map = window.Team6Map || {};

  map.createTooltip = container => {
    const tooltip = container
      .append("div")
      .attr("class", "dc-tooltip")
      .style("display", "none");

    function position(left, top) {
      const mapNode = container.node();
      const tipNode = tooltip.node();
      const padding = 8;
      const boundedLeft = Math.max(
        padding,
        Math.min(left, mapNode.clientWidth - tipNode.offsetWidth - padding)
      );
      const boundedTop = Math.max(
        padding,
        Math.min(top, mapNode.clientHeight - tipNode.offsetHeight - padding)
      );

      tooltip
        .style("left", `${boundedLeft}px`)
        .style("top", `${boundedTop}px`);
    }

    // Shows multi-line tooltip text with the first line (the state or
    // data-center name) in bold. Built from DOM nodes rather than innerHTML,
    // so names containing < or & are shown as text, never parsed as markup.
    // Line breaks come from `white-space: pre-line` on .dc-tooltip.
    function render(text) {
      const [title, ...rest] = String(text).split("\n");
      tooltip.text(""); // clear the previous content
      tooltip.append("strong").attr("class", "dc-tooltip__title").text(title);
      if (rest.length) tooltip.append("span").text(`\n${rest.join("\n")}`);
      tooltip.style("display", "block");
    }

    return {
      show(d) {
        render(
          `${d.name}\n` +
          `Owner: ${d.owner || "Not listed"}\n` +
          `Estimated IT power: ${map.powerText(d.power, "\n")}\n` +
          `Record date: ${d.date}`
        );
      },
      showText(text) {
        render(text);
      },
      move(event) {
        const [x, y] = d3.pointer(event, container.node());
        position(x + 12, y + 12);
      },
      focus(element) {
        const mapRect = container.node().getBoundingClientRect();
        const circleRect = element.getBoundingClientRect();
        position(
          circleRect.left - mapRect.left + circleRect.width / 2 + 12,
          circleRect.top - mapRect.top + circleRect.height / 2 + 12
        );
      },
      hide() {
        tooltip.style("display", "none");
      }
    };
  };
})();
