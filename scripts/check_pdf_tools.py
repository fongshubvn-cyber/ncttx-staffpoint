import sys

try:
    import win32com.client
    print("win32com available")
except Exception as e:
    print("win32com not available:", e)

try:
    import docx2pdf
    print("docx2pdf available")
except Exception as e:
    print("docx2pdf not available:", e)
