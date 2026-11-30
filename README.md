# Skak — Isometric Pixel Chess

A static HTML5/Canvas 2.5D isometric pixel-art chess game, ready to host on **GitHub Pages** with zero build steps.

## Features
- **Pixel-Perfect Isometric Board** rendered with `assets/white.png`, `assets/black.png`, `assets/grass.png`, `assets/sand.png`, `assets/water.png`, and sprite sheets `assets/Pieces/Pieces_white.png` & `Pieces_black.png`.
- **Full Standard Chess Rules**: castling, en passant, pawn promotion, check/checkmate, stalemate, 50-move rule, threefold repetition, and insufficient material detection.
- **Play Modes**: Local 2-Player or vs. Built-in AI (Easy / Medium / Hard).
- **Interactive Camera & Diorama**: 90° isometric rotation (`R`), 180° board flip (`F`), Island vs. Classic terrain toggle (`I`), coordinates toggle, move history (SAN), captured pieces, undo (`Z`), and synthesized Web Audio sound effects (`M`).

## Deploying to GitHub Pages
1. Push this folder to a GitHub repository.
2. Open **Settings → Pages** in your repository.
3. Under **Build and deployment**, select **Deploy from a branch**, choose your default branch (`main`) and `/ (root)`, then click **Save**.
4. Your isometric chess game will be live at `https://<your-username>.github.io/<repo-name>/`.

## Credits
- Pixel art assets by [LUEM](https://luem.itch.io/) (CC0 1.0 Public Domain).
