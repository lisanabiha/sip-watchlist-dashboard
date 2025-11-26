/**
 * Pure utility to extract text lines from a PDF file.
 * We pass pdfjsLib as a dependency so we can mock it in tests.
 */
export const extractTextFromPDF = async (file: File, pdfjsLib: any): Promise<string[]> => {
    const arrayBuffer = await file.arrayBuffer();

    // Load the document
    const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
    const textLines: string[] = [];

    // Loop through pages
    for (let i = 1; i <= pdf.numPages; i++) {
        const page = await pdf.getPage(i);
        const textContent = await page.getTextContent();

        // Extract strings, join them, split by newlines, and filter empty
        const pageText = textContent.items
            .map((item: any) => item.str)
            .join(" ")
            .split("\n")
            .map((line: string) => line.trim())
            .filter((line: string) => line.length > 0);

        textLines.push(...pageText);
    }

    return textLines;
};

/**
 * Filter logic - separates valid entity names from noise.
 * You can write unit tests for this specific logic!
 */
export const cleanExtractedLines = (lines: string[]): string[] => {
    return lines.filter((line) => {
        // Basic validation: Line must be longer than 3 chars
        // Add more rules here (e.g., ignore "Page 1 of 5", ignore "Confidential")
        return line && line.trim().length > 3;
    });
};