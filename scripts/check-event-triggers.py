#!/usr/bin/env python3
"""Chỉ đọc: kiểm các hàm chạy theo sự kiện (Firestore trigger) có được phép gọi không.

Hàm thế hệ 2 chạy theo sự kiện được Eventarc gọi bằng tài khoản dịch vụ của trigger. Tài khoản đó phải có quyền
roles/run.invoker trên chính dịch vụ Cloud Run của hàm; thiếu thì mọi lần gọi bị 403 và hàm không bao giờ chạy,
trong khi `firebase deploy` vẫn báo thành công. Chạy sau mỗi lần phát hành hàm chạy theo sự kiện:

    python3 scripts/check-event-triggers.py            # Cloud Shell, hoặc máy đã gcloud auth login

In "THIEU" kèm lệnh cấp quyền cho từng hàm còn thiếu. Script không tự cấp quyền.
"""
import collections
import json
import subprocess
import sys

PROJECT = 'leafy-summer-428518-c1'
REGION = 'asia-southeast1'


def run(*args):
    out = subprocess.run(list(args), capture_output=True, text=True)
    return out.stdout if out.returncode == 0 else ''


def main():
    triggers = json.loads(run('gcloud', 'eventarc', 'triggers', 'list', '--project', PROJECT, '--location', REGION, '--format=json') or '[]')
    missing = 0
    for trigger in triggers:
        dest = trigger.get('destination') or {}
        service = (dest.get('cloudRun') or {}).get('service', '') or (dest.get('cloudFunction') or '').split('/')[-1].lower()
        account = trigger.get('serviceAccount', '')
        policy = json.loads(run('gcloud', 'run', 'services', 'get-iam-policy', service, '--project', PROJECT, '--region', REGION, '--format=json') or '{}')
        invokers = [m for b in policy.get('bindings', []) if b.get('role') == 'roles/run.invoker' for m in b.get('members', [])]
        ok = f'serviceAccount:{account}' in invokers
        logs = json.loads(run('gcloud', 'logging', 'read',
                              f'resource.type="cloud_run_revision" AND resource.labels.service_name="{service}" AND httpRequest.requestMethod="POST"',
                              '--project', PROJECT, '--freshness=7d', '--limit=400', '--format=json') or '[]')
        status = dict(collections.Counter((e.get('httpRequest') or {}).get('status') for e in logs))
        print(('DUOC ' if ok else 'THIEU'), service, '| trigger gọi bằng:', account.split('@')[0], '| kết quả 7 ngày:', status)
        if not ok:
            missing += 1
            print(f'      gcloud run services add-iam-policy-binding {service} --project {PROJECT} --region {REGION} '
                  f'--member=serviceAccount:{account} --role=roles/run.invoker')
    print(f'{len(triggers)} trigger, thiếu quyền: {missing}')
    return 1 if missing else 0


if __name__ == '__main__':
    sys.exit(main())
