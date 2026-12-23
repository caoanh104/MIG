#!/usr/bin/env python3
"""Chỉ đọc: kiểm các hàm chạy theo sự kiện (Firestore trigger) của MIG có được phép gọi không.

Hàm thế hệ 2 chạy theo sự kiện được Eventarc gọi bằng tài khoản dịch vụ của trigger. Tài khoản đó phải có quyền
roles/run.invoker trên chính dịch vụ Cloud Run của hàm; thiếu thì mọi lần gọi bị 403 và hàm không bao giờ chạy,
trong khi `firebase deploy` vẫn báo thành công. Chạy từ thư mục gốc của kho, sau mỗi lần phát hành hàm loại này:

    python3 scripts/check-event-triggers.py            # Cloud Shell, hoặc máy đã gcloud auth login

Chỉ xét các hàm khai báo trong functions/src (project dùng chung với ứng dụng khác, trigger của họ bị bỏ qua).
In "THIEU" kèm lệnh cấp quyền cho từng hàm còn thiếu. Script không tự cấp quyền.
Mã thoát: 0 đủ quyền, 1 có hàm thiếu quyền hoặc chưa có trigger, 2 không đọc được dữ liệu từ Google Cloud.
"""
import collections
import json
import pathlib
import re
import subprocess
import sys

PROJECT = 'leafy-summer-428518-c1'
REGION = 'asia-southeast1'
SOURCE = pathlib.Path(__file__).resolve().parent.parent / 'functions' / 'src'
DECLARATION = re.compile(r'^export const (\w+)\s*=\s*onDocument(?:Written|Created|Updated|Deleted)\w*\(', re.M)


class CloudReadError(Exception):
    pass


def read_json(*args):
    """Chạy một lệnh gcloud chỉ đọc. Lệnh hỏng là lỗi, không được coi như kết quả rỗng."""
    try:
        out = subprocess.run(list(args), capture_output=True, text=True)
    except OSError as error:
        raise CloudReadError(f'không chạy được {args[0]}: {error}') from error
    if out.returncode != 0:
        raise CloudReadError(f'{" ".join(args[:4])} … thoát mã {out.returncode}: {out.stderr.strip()[:300]}')
    try:
        return json.loads(out.stdout or 'null')
    except ValueError as error:
        raise CloudReadError(f'{" ".join(args[:4])} … trả về không phải JSON') from error


def declared_functions():
    names = set()
    for path in SOURCE.rglob('*.ts'):
        if path.name.endswith('.test.ts'):
            continue
        names.update(DECLARATION.findall(path.read_text(encoding='utf-8')))
    return names


def destination_service(trigger):
    dest = trigger.get('destination') or {}
    return (dest.get('cloudRun') or {}).get('service', '') or (dest.get('cloudFunction') or '').split('/')[-1]


def recent_status(service):
    """Kết quả gọi 7 ngày gần đây, chỉ để tham khảo: không đọc được nhật ký thì vẫn kiểm quyền tiếp."""
    try:
        logs = read_json('gcloud', 'logging', 'read',
                         f'resource.type="cloud_run_revision" AND resource.labels.service_name="{service}" AND httpRequest.requestMethod="POST"',
                         '--project', PROJECT, '--freshness=7d', '--limit=400', '--format=json') or []
    except CloudReadError:
        return 'không đọc được nhật ký'
    return dict(collections.Counter((e.get('httpRequest') or {}).get('status') for e in logs))


def main():
    wanted = {name.lower(): name for name in declared_functions()}
    if not wanted:
        print(f'Không tìm thấy hàm chạy theo sự kiện nào trong {SOURCE}. Hãy chạy từ kho MIG.')
        return 2
    try:
        triggers = read_json('gcloud', 'eventarc', 'triggers', 'list', '--project', PROJECT, '--location', REGION, '--format=json')
        if not isinstance(triggers, list):
            raise CloudReadError('danh sách trigger không đúng dạng')
        missing = 0
        seen = set()
        skipped = 0
        for trigger in triggers:
            service = destination_service(trigger).lower()
            if service not in wanted:
                skipped += 1
                continue
            seen.add(service)
            account = trigger.get('serviceAccount', '')
            policy = read_json('gcloud', 'run', 'services', 'get-iam-policy', service, '--project', PROJECT, '--region', REGION, '--format=json') or {}
            invokers = [m for b in policy.get('bindings', []) if b.get('role') == 'roles/run.invoker' for m in b.get('members', [])]
            ok = bool(account) and f'serviceAccount:{account}' in invokers
            status = recent_status(service)
            print(('DUOC ' if ok else 'THIEU'), wanted[service], '| trigger gọi bằng:', account.split('@')[0] or '(không rõ)', '| kết quả 7 ngày:', status)
            if not ok:
                missing += 1
                if account:
                    print(f'      gcloud run services add-iam-policy-binding {service} --project {PROJECT} --region {REGION} '
                          f'--member=serviceAccount:{account} --role=roles/run.invoker')
    except CloudReadError as error:
        print(f'KHÔNG KIỂM ĐƯỢC: {error}')
        print('Chưa kết luận được gì. Kiểm tra gcloud đã đăng nhập, đúng project và có quyền xem.')
        return 2
    absent = sorted(wanted[name] for name in wanted if name not in seen)
    for name in absent:
        print('CHUA CO TRIGGER', name, '| hàm có trong mã nguồn nhưng chưa thấy trigger ở', REGION)
    print(f'{len(seen)} hàm đã kiểm, thiếu quyền: {missing}, chưa có trigger: {len(absent)}, trigger của ứng dụng khác bỏ qua: {skipped}')
    return 1 if missing or absent else 0


if __name__ == '__main__':
    sys.exit(main())
