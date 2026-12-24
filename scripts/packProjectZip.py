#!/usr/bin/env python3
import os
import shutil
import zipfile

EXCLUDE_DIRS = {
    'node_modules',
    '.git',
    '.playwright-cli',
    'dist',
    '.cache',
    '__pycache__',
    '.aistudio',
}

EXCLUDE_FILES = {
    '.env',
    '.env.local',
    '.env.production',
    '.DS_Store',
    'cortizo_project_archive.zip',
}

def create_archive():
    root_dir = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
    archive_name = 'cortizo_project_archive.zip'
    output_path = os.path.join(root_dir, archive_name)
    public_path = os.path.join(root_dir, 'public', archive_name)
    dist_path = os.path.join(root_dir, 'dist', archive_name)

    print(f"Creating archive from: {root_dir}")
    file_count = 0

    with zipfile.ZipFile(output_path, 'w', compression=zipfile.ZIP_DEFLATED, compresslevel=6) as zipf:
        for current_root, dirs, files in os.walk(root_dir):
            # Prune excluded directories
            dirs[:] = [d for d in dirs if d not in EXCLUDE_DIRS]
            
            for file in files:
                if file.endswith('.zip') or file in EXCLUDE_FILES:
                    continue
                # Skip temporary swap or log files
                if file.endswith('.tmp') or file.endswith('.log') or file.endswith('~'):
                    continue
                
                full_path = os.path.join(current_root, file)
                rel_path = os.path.relpath(full_path, root_dir)
                
                # Make sure relative path doesn't start with excluded folders
                first_seg = rel_path.split(os.sep)[0]
                if first_seg in EXCLUDE_DIRS:
                    continue

                zipf.write(full_path, arcname=rel_path)
                file_count += 1

    size_mb = os.path.getsize(output_path) / (1024 * 1024)
    print(f"Archive successfully created: {output_path}")
    print(f"Total files: {file_count}, Total size: {size_mb:.2f} MB")

    # Mirror to public directory for direct browser download
    os.makedirs(os.path.dirname(public_path), exist_ok=True)
    shutil.copyfile(output_path, public_path)
    print(f"Mirrored to: {public_path}")

    # Mirror to dist if dist exists
    if os.path.isdir(os.path.dirname(dist_path)):
        shutil.copyfile(output_path, dist_path)
        print(f"Mirrored to: {dist_path}")

if __name__ == '__main__':
    create_archive()
