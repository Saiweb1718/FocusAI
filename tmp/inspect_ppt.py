from collections import Counter
from pathlib import Path
from zipfile import ZipFile
import xml.etree.ElementTree as ET


PPT_PATH = Path(r"C:\Users\saide\Downloads\EMERGELEAFPPT.pptx")
NS = {
    "a": "http://schemas.openxmlformats.org/drawingml/2006/main",
    "p": "http://schemas.openxmlformats.org/presentationml/2006/main",
}


def read_xml(zip_file: ZipFile, name: str) -> ET.Element:
    return ET.fromstring(zip_file.read(name))


def iter_slide_names(zip_file: ZipFile) -> list[str]:
    slide_names = [
        name
        for name in zip_file.namelist()
        if name.startswith("ppt/slides/slide") and name.endswith(".xml")
    ]
    return sorted(slide_names, key=lambda item: int(item.rsplit("slide", 1)[1].split(".")[0]))


def main() -> None:
    fonts = Counter()
    levels = Counter()

    with ZipFile(PPT_PATH) as zip_file:
        slide_names = iter_slide_names(zip_file)
        print(f"slides {len(slide_names)}")

        for index, slide_name in enumerate(slide_names, 1):
            root = read_xml(zip_file, slide_name)
            paragraph_texts = []

            for paragraph in root.findall(".//a:p", NS):
                runs = []
                level = 0

                ppr = paragraph.find("a:pPr", NS)
                if ppr is not None and "lvl" in ppr.attrib:
                    level = int(ppr.attrib["lvl"])

                for run in paragraph.findall("a:r", NS):
                    text_node = run.find("a:t", NS)
                    if text_node is not None and text_node.text:
                        runs.append(text_node.text)
                    rpr = run.find("a:rPr", NS)
                    if rpr is not None and "sz" in rpr.attrib:
                        fonts[round(int(rpr.attrib["sz"]) / 100, 1)] += 1

                for field in paragraph.findall("a:fld", NS):
                    text_node = field.find("a:t", NS)
                    if text_node is not None and text_node.text:
                        runs.append(text_node.text)

                if runs:
                    levels[level] += 1
                    paragraph_texts.append("".join(runs).strip())

            if index <= 6:
                print(f"--- Slide {index} ---")
                for text in paragraph_texts[:10]:
                    if text:
                        print(text)

    print("top_font_sizes", fonts.most_common(12))
    print("bullet_levels", dict(levels))


if __name__ == "__main__":
    main()
