// pdfkit ships no declarations. The playground only hands its document class to the core's
// `toPdf` (`PdfHost.PDFDocument`, typed `unknown` there), so that is all this says of it.
declare module "pdfkit" {
  const PDFDocument: unknown;
  export default PDFDocument;
}
