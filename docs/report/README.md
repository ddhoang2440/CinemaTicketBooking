# CinemaHub Academic Report (LaTeX / pdfLaTeX)

## Files
- `main.tex`: Complete Vietnamese academic report structured per Section 4.1 requirements.
- `images/`: Verified desktop (`1440px`) and mobile (`375px`) screenshots embedded in `main.tex`.

## Compile with `pdflatex`
Run twice to generate table of contents, list of figures, and list of tables:

```bash
cd docs/report
pdflatex -interaction=nonstopmode main.tex
pdflatex -interaction=nonstopmode main.tex
```

Or upload the `docs/report/` folder directly to **Overleaf** with compiler set to **pdfLaTeX**.
