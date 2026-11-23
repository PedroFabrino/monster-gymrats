import type { ChallengeRecapCard } from "@/domain/challenge-recap";
import type { RecapFlavorHighlight, WrappedRecapCard } from "@/domain/recap";

const CARD_W = 1080;
const CARD_H = 1350;

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  box: {
    readonly x: number;
    readonly y: number;
    readonly w: number;
    readonly h: number;
    readonly r: number;
  },
): void {
  ctx.beginPath();
  ctx.roundRect(box.x, box.y, box.w, box.h, box.r);
  ctx.closePath();
}

function createPosterSurface(): {
  readonly canvas: HTMLCanvasElement;
  readonly ctx: CanvasRenderingContext2D;
} | null {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = CARD_W;
  canvas.height = CARD_H;
  const ctx = canvas.getContext("2d");
  if (ctx === null) return null;
  const bg = ctx.createLinearGradient(0, 0, CARD_W, CARD_H);
  bg.addColorStop(0, "#16220A");
  bg.addColorStop(0.45, "#111318");
  bg.addColorStop(1, "#0A0B0E");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, CARD_W, CARD_H);
  ctx.strokeStyle = "rgba(149, 214, 0, 0.35)";
  ctx.lineWidth = 4;
  drawRoundedRect(ctx, { x: 24, y: 24, w: CARD_W - 48, h: CARD_H - 48, r: 44 });
  ctx.stroke();
  return { canvas, ctx };
}

function drawPosterHeader(ctx: CanvasRenderingContext2D, title: string, badge: string): void {
  ctx.fillStyle = "#F8FAFC";
  ctx.font = "800 36px system-ui, sans-serif";
  ctx.fillText("MONSTER", 72, 110);
  ctx.fillStyle = "#95D600";
  ctx.fillText("RATS", 252, 110);

  ctx.fillStyle = "rgba(149, 214, 0, 0.14)";
  drawRoundedRect(ctx, { x: 72, y: 145, w: 340, h: 48, r: 24 });
  ctx.fill();
  ctx.fillStyle = "#95D600";
  ctx.font = "700 22px system-ui, sans-serif";
  ctx.fillText(badge.toUpperCase(), 96, 177);

  ctx.fillStyle = "#F8FAFC";
  ctx.font = "800 54px system-ui, sans-serif";
  ctx.fillText(title.slice(0, 26), 72, 265);
}

function drawMetricTiles(
  ctx: CanvasRenderingContext2D,
  tiles: readonly { readonly value: string; readonly label: string }[],
  y: number,
): void {
  const tileW = 296;
  tiles.forEach((tile, idx) => {
    const x = 72 + idx * (tileW + 24);
    ctx.fillStyle = "rgba(255, 255, 255, 0.05)";
    drawRoundedRect(ctx, { x, y, w: tileW, h: 150, r: 24 });
    ctx.fill();
    ctx.fillStyle = "#95D600";
    ctx.font = "800 44px system-ui, sans-serif";
    ctx.fillText(tile.value, x + 24, y + 74);
    ctx.fillStyle = "#94A3B8";
    ctx.font = "600 22px system-ui, sans-serif";
    ctx.fillText(tile.label.toUpperCase(), x + 24, y + 118);
  });
}

function drawTopFlavorsList(
  ctx: CanvasRenderingContext2D,
  topFlavors: readonly RecapFlavorHighlight[],
  startY: number,
): number {
  ctx.fillStyle = "#94A3B8";
  ctx.font = "700 22px system-ui, sans-serif";
  ctx.fillText("TOP FLAVORS", 72, startY);
  let y = startY + 28;
  for (const [idx, item] of topFlavors.slice(0, 3).entries()) {
    ctx.fillStyle = "rgba(255, 255, 255, 0.04)";
    drawRoundedRect(ctx, { x: 72, y, w: CARD_W - 144, h: 74, r: 18 });
    ctx.fill();
    ctx.fillStyle = item.color;
    drawRoundedRect(ctx, { x: 88, y: y + 16, w: 12, h: 42, r: 6 });
    ctx.fill();
    ctx.fillStyle = "#F8FAFC";
    ctx.font = "700 28px system-ui, sans-serif";
    ctx.fillText(`${idx + 1}. ${item.name.slice(0, 28)}`, 122, y + 47);
    ctx.fillStyle = "#95D600";
    ctx.fillText(`x${item.count}`, CARD_W - 160, y + 47);
    y += 90;
  }
  return y;
}

function canvasToBlob(canvas: HTMLCanvasElement): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), "image/png");
  });
}

/** Renders a Wrapped summary card to a 1080x1350 shareable PNG Blob on the client. */
export async function renderWrappedCardPng(card: WrappedRecapCard): Promise<Blob | null> {
  const surface = createPosterSurface();
  if (surface === null) return null;
  const { canvas, ctx } = surface;
  drawPosterHeader(ctx, card.subjectName, `${card.periodLabel} Wrapped`);
  ctx.fillStyle = "#95D600";
  ctx.font = "900 132px system-ui, sans-serif";
  ctx.fillText(String(card.totalCans), 72, 415);
  ctx.fillStyle = "#CBD5E1";
  ctx.font = "600 32px system-ui, sans-serif";
  ctx.fillText(`${card.monsterCans} Monster • ${card.newDexUnlocksCount} new Dex unlocks`, 72, 468);
  drawMetricTiles(
    ctx,
    [
      { value: `${card.dexProgress.pct}%`, label: "Flavor Dex" },
      { value: `${card.streakLongest}d`, label: "Best Streak" },
      { value: String(card.crownsCount), label: "Crowns" },
    ],
    520,
  );
  const nextY = drawTopFlavorsList(ctx, card.topFlavors, 735);
  if (card.crowns[0] !== undefined) {
    ctx.fillStyle = "#FFB703";
    ctx.font = "700 24px system-ui, sans-serif";
    ctx.fillText(
      `Crown: ${card.crowns[0].flavorName} (${card.crowns[0].holderName} x${card.crowns[0].count})`,
      72,
      Math.min(nextY + 56, CARD_H - 96),
    );
  }
  return canvasToBlob(canvas);
}

function drawChallengeHighlights(
  ctx: CanvasRenderingContext2D,
  card: ChallengeRecapCard,
  startY: number,
): void {
  let y = Math.min(startY + 42, CARD_H - 130);
  if (card.newDexUnlockNames.length > 0) {
    ctx.fillStyle = "#95D600";
    ctx.font = "700 24px system-ui, sans-serif";
    ctx.fillText(`Unlocked: ${card.newDexUnlockNames.slice(0, 3).join(", ")}`.slice(0, 56), 72, y);
    y += 42;
  }
  const champion = card.flavorChampions[0];
  if (champion !== undefined) {
    ctx.fillStyle = "#FFB703";
    ctx.font = "700 24px system-ui, sans-serif";
    ctx.fillText(
      `Crown: ${champion.flavorName} (${champion.displayName} x${champion.count})`.slice(0, 56),
      72,
      Math.min(y, CARD_H - 64),
    );
  }
}

/** Renders a Challenge Recap card to a 1080x1350 shareable PNG Blob on the client. */
export async function renderChallengeRecapCardPng(card: ChallengeRecapCard): Promise<Blob | null> {
  const surface = createPosterSurface();
  if (surface === null) return null;
  const { canvas, ctx } = surface;
  drawPosterHeader(ctx, card.challenge.name, card.completed ? "Challenge Recap" : "Live Standings");
  ctx.fillStyle = "#95D600";
  ctx.font = "800 54px system-ui, sans-serif";
  const winnerLabel =
    card.winner === null
      ? "No winner yet"
      : `#1 ${card.winner.displayName} (${card.winner.points} pts)`;
  ctx.fillText(winnerLabel.slice(0, 28), 72, 375);
  ctx.fillStyle = "#CBD5E1";
  ctx.font = "600 28px system-ui, sans-serif";
  ctx.fillText(
    `${card.totalCans} cans • ${card.participantCount} players • ${card.newDexUnlocksCount} Flavors unlocked`,
    72,
    430,
  );
  drawMetricTiles(
    ctx,
    [
      { value: String(card.totalCans), label: "Total Cans" },
      { value: `${card.bestStreakDays}d`, label: "Top Streak" },
      { value: String(card.flavorChampions.length), label: "Champions" },
    ],
    495,
  );
  const nextY = drawTopFlavorsList(ctx, card.topFlavors, 710);
  drawChallengeHighlights(ctx, card, nextY);
  return canvasToBlob(canvas);
}
