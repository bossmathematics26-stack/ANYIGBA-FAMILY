$ErrorActionPreference = "Stop"
$src = "C:\Users\HP\Documents\Default Project\chapter_two_source.txt"
$out = "C:\Users\HP\Documents\Default Project\Action_Research_Chapter_Two_Storytelling.docx"

$word = New-Object -ComObject Word.Application
$word.Visible = $false
$doc = $word.Documents.Add()
$sel = $word.Selection

# Page setup
$doc.PageSetup.TopMargin = 72
$doc.PageSetup.BottomMargin = 72
$doc.PageSetup.LeftMargin = 72
$doc.PageSetup.RightMargin = 72

function Reset-Para([int]$first, [int]$left, [int]$align) {
    $sel.ParagraphFormat.FirstLineIndent = $first
    $sel.ParagraphFormat.LeftIndent = $left
    $sel.ParagraphFormat.Alignment = $align
    $sel.ParagraphFormat.LineSpacingRule = 2
    $sel.ParagraphFormat.SpaceBefore = 0
    $sel.ParagraphFormat.SpaceAfter = 0
}

function Write-ItalicRuns([string]$text) {
    $parts = [regex]::Split($text, '(\*[^*]+\*)')
    foreach ($p in $parts) {
        if ($p -eq "") { continue }
        if ($p.StartsWith("*") -and $p.EndsWith("*") -and $p.Length -gt 2) {
            $sel.Font.Italic = $true
            $sel.TypeText($p.Substring(1, $p.Length - 2))
        } else {
            $sel.Font.Italic = $false
            $sel.TypeText($p)
        }
    }
}

$lines = Get-Content -LiteralPath $src -Encoding UTF8
$firstHeading = $true

foreach ($line in $lines) {
    if ([string]::IsNullOrWhiteSpace($line)) { continue }
    $tag = $line.Substring(0, 2)
    $text = $line.Substring(3)

    switch ($tag) {
        "#C" {
            Reset-Para 0 0 1
            $sel.Font.Name = "Times New Roman"
            $sel.Font.Size = 12
            $sel.Font.Bold = $true
            $sel.Font.Italic = $false
            $sel.TypeText($text)
            $sel.TypeParagraph()
        }
        "#H" {
            Reset-Para 0 0 3
            if (-not $firstHeading) { $sel.TypeParagraph() }
            $sel.Font.Name = "Times New Roman"
            $sel.Font.Size = 12
            $sel.Font.Bold = $true
            $sel.Font.Italic = $false
            $sel.TypeText($text)
            $sel.TypeParagraph()
        }
        "#S" {
            Reset-Para 0 0 3
            $sel.TypeParagraph()
            $sel.Font.Name = "Times New Roman"
            $sel.Font.Size = 12
            $sel.Font.Bold = $true
            $sel.Font.Italic = $false
            $sel.TypeText($text)
            $sel.TypeParagraph()
        }
        "#P" {
            Reset-Para 36 0 3
            $sel.Font.Name = "Times New Roman"
            $sel.Font.Size = 12
            $sel.Font.Bold = $false
            $sel.Font.Italic = $false
            $sel.TypeText($text)
            $sel.TypeParagraph()
        }
        "#R" {
            Reset-Para -36 36 3
            $sel.Font.Name = "Times New Roman"
            $sel.Font.Size = 12
            $sel.Font.Bold = $false
            $sel.Font.Italic = $false
            Write-ItalicRuns $text
            $sel.Font.Italic = $false
            $sel.TypeParagraph()
        }
    }
    $firstHeading = $false
}

# Page break before REFERENCES: find the REFERENCES heading paragraph and insert break before it is complex.
# Instead, rebuild is simpler, but we can insert a page break by locating the paragraph with text REFERENCES.
$find = $doc.Content.Find
$find.ClearFormatting()
$find.Text = "REFERENCES"
$find.Forward = $true
$find.Wrap = 1
if ($find.Execute()) {
    $sel.SetRange($find.Start, $find.Start)
    $sel.InsertBreak(7)
}

# Document metadata scrub
$builtin = $doc.BuiltInDocumentProperties
foreach ($p in @("Title","Subject","Author","Keywords","Comments","Last Author","Company","Manager","Category","Hyperlink Base")) {
    try { $prop = $builtin.Item($p); [System.__ComObject].InvokeMember("Value",[System.Reflection.BindingFlags]::SetProperty,$null,$prop,"") } catch {}
}
try { $doc.RemovePersonalInformation = $true } catch {}

$doc.SaveAs([ref]$out, [ref]16)
$doc.Close([ref]$false)
$word.Quit()
[System.Runtime.Interopservices.Marshal]::ReleaseComObject($word) | Out-Null
"saved: $out"
